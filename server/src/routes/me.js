import { reflections } from "./reflections.js";
// 로그인한 본인 정보
import { Router } from "express";
import { z } from "zod";
import { query, withConnection } from "../db.js";
import { requireAuth, defaultMode, effectiveMode } from "../auth.js";
import { idField, listRoadmaps } from "../roadmap-store.js";
import { parseOrThrow } from "../errors.js";
import { loadAccount, loadExtracurricular, loadRecords, loadRequirementRows, pointsFor, simulateTrackChange } from "../graduation-store.js";
import { buildRequirements, summarizeRecords } from "../graduation.js";
import { NO_BASIS_NOTICE, stringifyIds } from "./progress.js";

export const meRouter = Router();
meRouter.use(requireAuth);
meRouter.use("/reflections", reflections);

const trackOrNull = (id, code, name) => (id == null ? null : { id: String(id), code, name });

// GET /api/v1/me: 프로필, 학적 요약, 실제 1·2트랙, 기본/현재 모드
meRouter.get("/", async (req, res) => {
  const [a] = await query(
    `SELECT a.id AS "id", a.login_id AS "loginId", a.role AS "role", a.display_name AS "displayName",
            a.email AS "email", a.admission_year AS "admissionYear", a.grade_level AS "gradeLevel",
            a.current_term_code AS "currentTermCode", a.mode_override AS "modeOverride",
            a.career_title AS "careerTitle", a.company AS "company", a.is_sample AS "isSample",
            d.id AS "departmentId", d.name AS "departmentName", d.college_name AS "collegeName",
            p.id AS "primaryId", p.code AS "primaryCode", p.name AS "primaryName",
            s.id AS "secondaryId", s.code AS "secondaryCode", s.name AS "secondaryName"
       FROM accounts a
       LEFT JOIN departments d ON d.id = a.department_id
       LEFT JOIN tracks p ON p.id = a.actual_primary_track_id
       LEFT JOIN tracks s ON s.id = a.actual_secondary_track_id
      WHERE a.id = :id`,
    { id: req.accountId },
  );

  res.json({
    id: String(a.id),
    loginId: a.loginId,
    role: a.role,
    displayName: a.displayName,
    email: a.email,
    department: a.departmentId == null
      ? null
      : { id: String(a.departmentId), name: a.departmentName, collegeName: a.collegeName },
    admissionYear: a.admissionYear,
    gradeLevel: a.gradeLevel,
    currentTermCode: a.currentTermCode,
    actualPrimaryTrack: trackOrNull(a.primaryId, a.primaryCode, a.primaryName),
    actualSecondaryTrack: trackOrNull(a.secondaryId, a.secondaryCode, a.secondaryName),
    defaultMode: defaultMode(a),
    modeOverride: a.modeOverride,
    effectiveMode: effectiveMode(a),
    careerTitle: a.careerTitle,
    company: a.company,
    isSample: a.isSample,
  });
});

// GET /api/v1/me/roadmaps: 내 로드맵 목록(대표 여부, 공개 상태 포함)
// 계정당 로드맵이 몇 개뿐이라 한 번에 반환, 응답 모양만 목록 공통 형식({ items, nextCursor })
meRouter.get("/roadmaps", async (req, res) => {
  const items = await withConnection((conn) => listRoadmaps(conn, req.accountId));
  res.json({ items, nextCursor: null });
});

// GET /api/v1/me/academic-records: 본인 교과 이수 원장(조회 전용, 학생 수정 API 없음, PROG-02)
// items 는 기록 그대로(재수강 이력 포함), courses 는 과목별 현재 상태(재수강은 학점 한 번, 최근 확정 성적)
meRouter.get("/academic-records", async (req, res) => {
  const records = await withConnection((conn) => loadRecords(conn, req.accountId));
  res.json(
    stringifyIds({
      items: records.map((r) => ({
        id: String(r.id),
        course: { id: String(r.courseId), code: r.courseCode, name: r.courseName, credits: r.courseCredits },
        takenYear: r.takenYear,
        termCode: r.termCode,
        gradeLetter: r.gradeLetter,
        earnedCredits: r.earnedCredits,
        recordCategory: r.recordCategory,
        recognizedTrack: r.recognizedTrackId == null ? null : { id: String(r.recognizedTrackId), name: r.recognizedTrackName },
        isSample: r.isSample,
        sourceNote: r.sourceNote,
      })),
      courses: summarizeRecords(records),
      nextCursor: null,
    }),
  );
});

// GET /api/v1/me/extracurricular-records: 본인 비교과 포인트 원장과 학기별 인정 포인트(학기당 200pt, 8학기차 400pt)
meRouter.get("/extracurricular-records", async (req, res) => {
  const result = await withConnection(async (conn) => {
    const account = await loadAccount(conn, req.accountId);
    const items = await loadExtracurricular(conn, req.accountId);
    // 필요 포인트는 입학년도에 맞는 졸업 요건에서 읽음(없으면 null, 진행률 API 와 같은 기준)
    const required = buildRequirements(await loadRequirementRows(conn, account)).points;
    return { items, points: pointsFor(account, items, required) };
  });
  res.json({
    items: result.items.map((e) => ({ ...e, id: String(e.id) })),
    recognized: result.points,
    nextCursor: null,
  });
});

const trackChangeSchema = z
  .object({
    newPrimaryTrackId: idField,
    newSecondaryTrackId: idField,
    roadmapId: idField.optional(),
  })
  .strict()
  .refine((b) => b.newPrimaryTrackId !== b.newSecondaryTrackId, {
    message: "1트랙과 2트랙은 서로 다른 트랙이어야 합니다.",
    path: ["newSecondaryTrackId"],
  });

// POST /api/v1/me/track-change-simulation: 트랙을 바꾸면 일반선택으로 바뀌는 학점과 새 조합의 부족 학점(EXPL-04). 저장 안 함
meRouter.post("/track-change-simulation", async (req, res) => {
  const body = parseOrThrow(trackChangeSchema, req.body ?? {});
  const sim = await withConnection((conn) => simulateTrackChange(conn, req.accountId, body));
  const { result, basis } = sim;
  res.json(
    stringifyIds({
      currentTermOrdinal: sim.currentTermOrdinal,
      remainingTerms: sim.remainingTerms,
      currentTracks: sim.currentTracks.map((t) => ({ trackId: t.id, name: t.name })),
      newTracks: sim.newTracks.map((t) => ({ trackId: t.id, name: t.name })),
      roadmapId: sim.roadmapId,
      convertedToGeneralElective: result.convertedToGeneralElective,
      convertedCredits: result.convertedCredits,
      totalCredits: result.totalCredits,
      majorCredits: result.majorCredits,
      generalElective: result.generalElective,
      newTrackStatus: result.newTrackStatus,
      eligibleWithPlan: result.eligibleWithPlan,
      missingCredits: result.missingCredits,
      missingCourses: result.missingCourses,
      basis,
      notice: basis ? `${result.notice}. 실제 트랙과 이수 기록은 바뀌지 않음` : `${result.notice}. ${NO_BASIS_NOTICE}`,
    }),
  );
});
