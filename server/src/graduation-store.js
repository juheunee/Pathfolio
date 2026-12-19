// 졸업 계산 입력을 DB 에서 읽음(진행률, 졸업 시뮬레이션, 이수 원장 조회 공용). 계산 자체는 graduation.js
import { notFound } from "./errors.js";
import { buildRequirements, computeGraduation, computePoints } from "./graduation.js";

function inList(prefix, ids) {
  return {
    sql: ids.map((_, i) => `:${prefix}${i}`).join(", "),
    binds: Object.fromEntries(ids.map((id, i) => [`${prefix}${i}`, id])),
  };
}

export async function loadAccount(conn, accountId) {
  const [a] = (
    await conn.execute(
      `SELECT role AS "role", admission_year AS "admissionYear", grade_level AS "gradeLevel",
              current_term_code AS "currentTermCode", department_id AS "departmentId"
         FROM accounts WHERE id = :accountId`,
      { accountId },
    )
  ).rows;
  return a;
}

// 지금 몇 번째 학기인지. 졸업생이나 학적 정보가 없으면 null(남은 학기 계산 안 함)
export function currentOrdinal(a) {
  if (a.role !== "STUDENT" || a.gradeLevel == null) return null;
  return (a.gradeLevel - 1) * 2 + (a.currentTermCode === "2" ? 2 : 1);
}

// 교과 이수 원장(학생 수정 불가)
export async function loadRecords(conn, accountId) {
  return (
    await conn.execute(
      `SELECT r.id AS "id", r.course_id AS "courseId", c.code AS "courseCode", c.name AS "courseName",
              c.credits AS "courseCredits", c.liberal_area AS "liberalArea",
              r.taken_year AS "takenYear", r.term_code AS "termCode", r.grade_letter AS "gradeLetter",
              r.earned_credits AS "earnedCredits", r.record_category AS "recordCategory",
              r.recognized_track_id AS "recognizedTrackId", t.name AS "recognizedTrackName",
              r.is_sample AS "isSample", r.source_note AS "sourceNote"
         FROM academic_records r
         JOIN courses c ON c.id = r.course_id
         LEFT JOIN tracks t ON t.id = r.recognized_track_id
        WHERE r.account_id = :accountId
        ORDER BY r.taken_year,
                 CASE r.term_code WHEN '1' THEN 1 WHEN 'SUMMER' THEN 2 WHEN 'SANGSANG' THEN 3 WHEN '2' THEN 4 ELSE 5 END,
                 c.code`,
      { accountId },
    )
  ).rows;
}

// 비교과 포인트 원장(학생 수정 불가)
export async function loadExtracurricular(conn, accountId) {
  return (
    await conn.execute(
      `SELECT e.id AS "id", e.earned_year AS "earnedYear", e.term_code AS "termCode", e.earned_points AS "earnedPoints",
              k.name AS "categoryName", p.name AS "programName", e.is_sample AS "isSample", e.source_note AS "sourceNote"
         FROM extracurricular_records e
         JOIN extracurricular_categories k ON k.id = e.category_id
         LEFT JOIN extracurricular_programs p ON p.id = e.program_id
        WHERE e.account_id = :accountId
        ORDER BY e.earned_year, e.term_code, e.id`,
      { accountId },
    )
  ).rows;
}

export function pointsFor(account, extracurricular, required) {
  return computePoints(extracurricular, {
    admissionYear: account.admissionYear ?? new Date().getFullYear(),
    currentOrdinal: currentOrdinal(account),
    required: required ?? null,
  });
}

// 입학년도에 맞는 졸업 요건. 맞는 행이 없으면 다른 학번 기준으로 대신 계산하지 않고 빈 목록(트랙 비교 API 와 같은 방식)
// 다른 학번 기준의 판정이 공식처럼 보이지 않게 하려는 것. 호출하는 쪽에서 basis: null 과 확인 필요 안내를 내보냄
export async function loadRequirementRows(conn, account) {
  if (account.admissionYear == null) return [];
  return (
    await conn.execute(
      `SELECT requirement_type AS "requirementType", target_key AS "targetKey", required_value AS "requiredValue",
              curriculum_type AS "curriculumType", admission_year_from AS "admissionYearFrom", admission_year_to AS "admissionYearTo",
              is_sample AS "isSample", source_note AS "sourceNote"
         FROM graduation_requirements
        WHERE admission_year_from <= :y AND (admission_year_to IS NULL OR admission_year_to >= :y)
          AND (department_id IS NULL OR department_id = :departmentId)`,
      { y: account.admissionYear, departmentId: account.departmentId ?? null },
    )
  ).rows;
}

// 트랙별 가장 최근 교육과정 연도의 인정 규칙. courseIds 를 주면 그 과목만
async function loadTrackRules(conn, trackIds, courseIds) {
  if (courseIds && courseIds.length === 0) return [];
  const tracks = inList("t", trackIds);
  const courses = courseIds ? inList("c", courseIds) : null;
  return (
    await conn.execute(
      `SELECT r.track_id AS "trackId", r.course_id AS "courseId", r.recognition_category AS "category",
              c.code AS "code", c.name AS "name", c.credits AS "credits"
         FROM track_course_rules r JOIN courses c ON c.id = r.course_id
        WHERE r.track_id IN (${tracks.sql})
          ${courses ? `AND r.course_id IN (${courses.sql})` : ""}
          AND r.catalog_year = (SELECT MAX(r2.catalog_year) FROM track_course_rules r2 WHERE r2.track_id = r.track_id)
        ORDER BY r.track_id, c.code`,
      { ...tracks.binds, ...(courses?.binds ?? {}) },
    )
  ).rows;
}

// 로드맵 한 개의 졸업 계산 전체. 본인 로드맵이 아니면 404
export async function evaluateRoadmap(conn, roadmapId, accountId) {
  const [roadmap] = (
    await conn.execute(
      `SELECT r.id AS "id", r.primary_track_id AS "primaryId", p.name AS "primaryName",
              r.secondary_track_id AS "secondaryId", s.name AS "secondaryName"
         FROM roadmaps r JOIN tracks p ON p.id = r.primary_track_id JOIN tracks s ON s.id = r.secondary_track_id
        WHERE r.id = :roadmapId AND r.owner_id = :accountId`,
      { roadmapId, accountId },
    )
  ).rows;
  if (!roadmap) throw notFound("로드맵을 찾을 수 없습니다.");
  const tracks = [
    { id: roadmap.primaryId, name: roadmap.primaryName },
    { id: roadmap.secondaryId, name: roadmap.secondaryName },
  ];

  const account = await loadAccount(conn, accountId);
  const reqRows = await loadRequirementRows(conn, account);
  const requirements = buildRequirements(reqRows);
  const records = await loadRecords(conn, accountId);
  const extracurricular = await loadExtracurricular(conn, accountId);

  const items = (
    await conn.execute(
      `SELECT i.id AS "itemId", i.kind AS "kind", i.course_id AS "courseId", i.is_retake AS "isRetake",
              i.is_completed AS "isCompleted", c.code AS "code", c.name AS "name", c.credits AS "credits",
              c.liberal_area AS "liberalArea"
         FROM roadmap_items i
         JOIN roadmap_terms t ON t.id = i.term_id
         LEFT JOIN courses c ON c.id = i.course_id
        WHERE i.roadmap_id = :roadmapId
        ORDER BY t.plan_year, CASE t.term_code WHEN '1' THEN 1 WHEN 'SUMMER' THEN 2 WHEN 'SANGSANG' THEN 3 WHEN '2' THEN 4 ELSE 5 END,
                 i.sort_order, i.id`,
      { roadmapId },
    )
  ).rows;
  const courseItems = items.filter((i) => i.kind === "COURSE");
  const trackIds = tracks.map((t) => t.id);
  const rules = await loadTrackRules(conn, trackIds, [...new Set(courseItems.map((i) => i.courseId))]);
  const plannedCourses = courseItems.map((i) => ({
    ...i,
    itemId: String(i.itemId),
    rules: rules.filter((r) => r.courseId === i.courseId).map((r) => ({ trackId: r.trackId, category: r.category })),
  }));
  const requiredCourses = {};
  for (const r of await loadTrackRules(conn, trackIds)) {
    if (r.category !== "MAJOR_REQUIRED") continue;
    (requiredCourses[r.trackId] ??= []).push({ courseId: r.courseId, code: r.code, name: r.name, credits: r.credits });
  }

  const points = pointsFor(account, extracurricular, requirements.points);
  const result = computeGraduation({ requirements, tracks, records, plannedCourses, requiredCourses, points });

  // 로드맵 진행률: 완료 체크했거나, 교과 카드면 공식 이수 원장에서 취득이 확인된 카드
  const earned = new Set(result.official.filter((c) => c.status === "EARNED").map((c) => c.courseId));
  const completed = items.filter((i) => i.isCompleted || (i.kind === "COURSE" && earned.has(i.courseId))).length;

  return {
    roadmap: { id: String(roadmap.id), tracks: tracks.map((t) => ({ id: String(t.id), name: t.name })) },
    result,
    points,
    completion: { totalItems: items.length, completedItems: completed, rate: items.length ? Math.round((completed / items.length) * 100) : 0 },
    basis:
      reqRows.length === 0
        ? null
        : (() => {
            // 트랙 학점처럼 여러 학번 공통인 행보다 이 학번 구간에만 맞는 행(시작 연도가 가장 늦은 행)을 근거로 보여 줌
            const main = reqRows.reduce((a, b) => ((b.admissionYearFrom ?? 0) > (a.admissionYearFrom ?? 0) ? b : a));
            return {
              admissionYear: account.admissionYear,
              curriculumType: main.curriculumType ?? null,
              admissionYearFrom: main.admissionYearFrom ?? null,
              admissionYearTo: main.admissionYearTo ?? null,
              isSample: reqRows.some((r) => r.isSample),
              sourceNote: main.sourceNote ?? null,
            };
          })(),
  };
}
