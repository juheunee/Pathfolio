// 로그인한 본인 정보
import { Router } from "express";
import { query, withConnection } from "../db.js";
import { requireAuth, defaultMode, effectiveMode } from "../auth.js";
import { listRoadmaps } from "../roadmap-store.js";

export const meRouter = Router();
meRouter.use(requireAuth);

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
