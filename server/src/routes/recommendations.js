// 홀랜드(RIASEC) 자체 검사와 1·2트랙 조합 추천(RECO-01, S-04/S-05)
// 규칙은 holland.js(riasec-map-v4). 결과는 저장하지 않음(같은 입력이면 같은 결과라 다시 계산하면 됨)
import { Router } from "express";
import { z } from "zod";
import { withConnection } from "../db.js";
import { requireAuth } from "../auth.js";
import { parseOrThrow } from "../errors.js";
import {
  EXTERNAL_TEST,
  FREE_FIRST_TRACK_DEPARTMENTS,
  KEYWORDS,
  MAX_KEYWORDS,
  QUESTIONS,
  RULE_VERSION,
  SCALE,
  TYPES,
  recommendTracks,
  topTypes,
  typeScores,
} from "../holland.js";

// /api/v1 에 바로 연결하므로 경로마다 로그인 검사
export const recommendationsRouter = Router();

const NOTICE = "팀이 정한 규칙으로 계산한 추천이며 공식 진단 결과가 아닙니다. 고용24 직업선호도검사도 함께 참고하세요.";
const typeCodes = TYPES.map((t) => t.code);
const labelOf = (code) => TYPES.find((t) => t.code === code).label;

// GET /api/v1/holland/questions: 12문항, 관심 키워드, 척도 안내
recommendationsRouter.get("/holland/questions", requireAuth, (req, res) => {
  res.json({
    ruleVersion: RULE_VERSION,
    scale: SCALE,
    types: TYPES,
    questions: QUESTIONS,
    keywords: KEYWORDS.map(({ code, label }) => ({ code, label })),
    maxKeywords: MAX_KEYWORDS,
    externalTest: EXTERNAL_TEST,
    notice: NOTICE,
  });
});

const answer = z.number().int().min(SCALE.min).max(SCALE.max);
const keywordsField = z
  .array(z.enum(KEYWORDS.map((k) => k.code)))
  .max(MAX_KEYWORDS, `관심 키워드는 ${MAX_KEYWORDS}개까지 고를 수 있습니다.`)
  .refine((list) => new Set(list).size === list.length, "같은 키워드를 두 번 고를 수 없습니다.")
  .default([]);

const recommendationSchema = z.discriminatedUnion("inputMethod", [
  z
    .object({
      inputMethod: z.literal("QUESTIONNAIRE"),
      answers: z.object(Object.fromEntries(QUESTIONS.map((q) => [q.id, answer]))).strict(),
      keywords: keywordsField,
    })
    .strict(),
  z
    .object({
      inputMethod: z.literal("DIRECT"),
      selectedTypes: z
        .array(z.enum(typeCodes))
        .length(2, "유형을 1순위, 2순위 순서로 2개 골라 주세요.")
        .refine(([a, b]) => a !== b, "서로 다른 유형 2개를 골라 주세요."),
      keywords: keywordsField,
    })
    .strict(),
]);

const trackView = (t, picked) => ({
  id: String(t.id),
  code: t.code,
  name: t.name,
  department: { id: String(t.departmentId), name: t.departmentName, collegeName: t.collegeName },
  score: picked.score,
  reason: picked.reason,
  keywordBonus: picked.keywordBonus,
  isSample: t.isSample,
});

// POST /api/v1/explore/recommendations: 문항 답 또는 유형 직접 선택 → 1·2트랙 조합 추천
recommendationsRouter.post("/explore/recommendations", requireAuth, async (req, res) => {
  const body = parseOrThrow(recommendationSchema, req.body ?? {});

  const result = await withConnection(async (conn) => {
    const [me] = (
      await conn.execute(
        `SELECT d.name AS "departmentName", d.college_name AS "collegeName"
           FROM accounts a LEFT JOIN departments d ON d.id = a.department_id WHERE a.id = :accountId`,
        { accountId: req.accountId },
      )
    ).rows;
    const tracks = (
      await conn.execute(
        `SELECT t.id AS "id", t.code AS "code", t.name AS "name", t.is_sample AS "isSample",
                d.id AS "departmentId", d.name AS "departmentName", d.college_name AS "collegeName"
           FROM tracks t JOIN departments d ON d.id = t.department_id`,
      )
    ).rows;
    return { me, tracks };
  });

  const { me, tracks } = result;
  const byCode = new Map(tracks.map((t) => [t.code, t]));

  // 1트랙 범위: 입학 단과대학 트랙(상상력인재학부, 학적 정보 없는 계정은 전체)
  const allColleges = me?.collegeName == null || FREE_FIRST_TRACK_DEPARTMENTS.includes(me.departmentName);
  const firstTrackCodes = allColleges ? null : tracks.filter((t) => t.collegeName === me.collegeName).map((t) => t.code);

  const scores = body.inputMethod === "QUESTIONNAIRE" ? typeScores(body.answers) : null;
  const top = scores ? topTypes(scores, body.keywords) : body.selectedTypes;
  const picked = recommendTracks({
    topTypes: top,
    keywords: body.keywords,
    firstTrackCodes,
    availableCodes: tracks.map((t) => t.code),
  });

  const primary = picked && byCode.get(picked.primary.code);
  const secondary = picked && byCode.get(picked.secondary.code);
  res.json({
    ruleVersion: RULE_VERSION,
    inputMethod: body.inputMethod,
    typeScores: scores,
    topTypes: top.map((code, i) => ({ rank: i + 1, code, label: labelOf(code), score: scores ? scores[code] : null })),
    keywords: body.keywords.map((code) => ({ code, label: KEYWORDS.find((k) => k.code === code).label })),
    firstTrackScope: { allColleges, collegeName: allColleges ? null : me.collegeName },
    // 입학 단과대학 트랙이 시연 범위에 없으면 추천하지 않음(다른 단과대학 트랙으로 대신하지 않음)
    recommendation: picked
      ? {
          primaryTrack: trackView(primary, picked.primary),
          secondaryTrack: trackView(secondary, picked.secondary),
          sameDepartment: primary.departmentId === secondary.departmentId,
          sameCollege: primary.collegeName === secondary.collegeName,
        }
      : null,
    unavailableReason: picked ? null : "입학한 단과대학의 트랙이 시연 범위에 없어 추천할 수 없습니다.",
    alternative: picked?.alternative ? { label: "관심 분야 기준 대안", track: trackView(byCode.get(picked.alternative.code), picked.alternative) } : null,
    externalTest: EXTERNAL_TEST,
    notice: NOTICE,
  });
});
