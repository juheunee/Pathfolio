// 로드맵별 진행률(PROG-01)과 졸업 시뮬레이션(RESULT-01). /roadmaps/:roadmapId 아래에 연결
// 로드맵마다 1·2트랙 조합이 달라 결과도 다르다. 학교 공식 판정이 아님을 응답에 함께 넣는다
import { Router } from "express";
import { withConnection } from "../db.js";
import { toId } from "../roadmap-store.js";
import { evaluateRoadmap } from "../graduation-store.js";

export const progressRouter = Router({ mergeParams: true });

// 응답의 ID 는 문자열(API 공통 규칙)
const ID_KEYS = new Set(["trackId", "courseId", "fromTrackId", "recognizedTrackId"]);
export function stringifyIds(value) {
  if (Array.isArray(value)) return value.map(stringifyIds);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, ID_KEYS.has(k) && v != null ? String(v) : stringifyIds(v)]),
    );
  }
  return value;
}

const statusOf = (rows, key) => rows.find((r) => r.key === key);
// 입학년도에 맞는 졸업 요건이 없을 때 안내(basis: null 과 함께)
export const NO_BASIS_NOTICE = "입학년도에 맞는 졸업 요건이 없어 판정하지 않음(확인 필요)";
const noticeOf = (basis, result) => (basis ? result.notice : `${result.notice}. ${NO_BASIS_NOTICE}`);

// GET /api/v1/roadmaps/:roadmapId/progress: 학점(실제·계획), 비교과 포인트, 로드맵 진행률, 포인트 채우기 가능 여부
progressRouter.get("/progress", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const { roadmap, result, points, completion, basis } = await withConnection((conn) =>
    evaluateRoadmap(conn, roadmapId, req.accountId),
  );
  const total = statusOf(result.requirements, "TOTAL_CREDITS");
  const inProgress = result.official.filter((c) => c.status === "IN_PROGRESS").reduce((s, c) => s + c.credits, 0);
  res.json(
    stringifyIds({
      roadmapId: roadmap.id,
      tracks: roadmap.tracks,
      earnedCredits: total?.actual ?? 0,
      inProgressCredits: inProgress,
      plannedCredits: (total?.withPlan ?? 0) - (total?.actual ?? 0) - inProgress,
      requiredCredits: total?.required ?? null,
      creditsByCategory: result.requirements
        .filter((r) => r.key !== "EXTRACURRICULAR_POINTS")
        .map(({ key, label, required, actual, withPlan, trackId }) => ({ key, label, required, actual, withPlan, trackId })),
      generalElective: result.info.generalElective,
      extracurricular: {
        required: points.required,
        recognized: points.recognized,
        raw: points.raw,
        byCategory: Object.entries(points.byCategory).map(([category, rawPoints]) => ({ category, rawPoints })),
        terms: points.terms,
      },
      pointGuide: points.guide,
      roadmapCompletion: completion,
      basis,
      notice: noticeOf(basis, result),
    }),
  );
});

// GET /api/v1/roadmaps/:roadmapId/graduation-simulation: 실제 취득만 / 계획 포함 졸업 가능 여부와 부족한 요건
progressRouter.get("/graduation-simulation", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const { roadmap, result, basis } = await withConnection((conn) => evaluateRoadmap(conn, roadmapId, req.accountId));
  const total = statusOf(result.requirements, "TOTAL_CREDITS");
  res.json(
    stringifyIds({
      roadmapId: roadmap.id,
      tracks: roadmap.tracks,
      eligibleActual: result.eligibleActual,
      eligibleWithPlan: result.eligibleWithPlan,
      actual: { totalCredits: total?.actual ?? 0 },
      withPlan: { totalCredits: total?.withPlan ?? 0 },
      requirements: result.requirements,
      missingCredits: result.missingCredits,
      missingCourses: result.missingCourses,
      convertedToGeneralElective: result.convertedToGeneralElective,
      plannedAssignments: result.plannedAssignments,
      basis,
      notice: noticeOf(basis, result),
    }),
  );
});
