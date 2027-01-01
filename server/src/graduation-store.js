// 졸업 계산 입력을 DB 에서 읽음(진행률, 졸업 시뮬레이션, 이수 원장 조회 공용). 계산 자체는 graduation.js
import { badRequest, notFound, unprocessable } from "./errors.js";
import {
  TRACK_CHANGE_TERMS, buildRequirements, compareRecognition, compareTrackChange, computeGraduation, computePoints, movableCourses, summarizeRecords,
} from "./graduation.js";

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
export async function loadTrackRules(conn, trackIds, courseIds) {
  if (courseIds && courseIds.length === 0) return [];
  const tracks = inList("t", trackIds);
  const courses = courseIds ? inList("c", courseIds) : null;
  return (
    await conn.execute(
      `SELECT r.track_id AS "trackId", r.course_id AS "courseId", r.recognition_category AS "category",
              r.recommended_year AS "recommendedYear", c.code AS "code", c.name AS "name", c.credits AS "credits"
         FROM track_course_rules r JOIN courses c ON c.id = r.course_id
        WHERE r.track_id IN (${tracks.sql})
          ${courses ? `AND r.course_id IN (${courses.sql})` : ""}
          AND r.catalog_year = (SELECT MAX(r2.catalog_year) FROM track_course_rules r2 WHERE r2.track_id = r.track_id)
        ORDER BY r.track_id, c.code`,
      { ...tracks.binds, ...(courses?.binds ?? {}) },
    )
  ).rows;
}

// 로드맵의 1·2트랙 중 이 과목을 인정하는 트랙(1트랙 먼저)
export async function recognizingTracks(conn, roadmapId, courseId) {
  const tracks = (
    await conn.execute(
      `SELECT t.id AS "id", t.name AS "name"
         FROM roadmaps r JOIN tracks t ON t.id IN (r.primary_track_id, r.secondary_track_id)
        WHERE r.id = :roadmapId
        ORDER BY CASE t.id WHEN r.primary_track_id THEN 1 ELSE 2 END`,
      { roadmapId },
    )
  ).rows;
  const rules = await loadTrackRules(conn, tracks.map((t) => t.id), [courseId]);
  return tracks.flatMap((t) => {
    const rule = rules.find((r) => r.trackId === t.id);
    return rule ? [{ ...t, category: rule.category }] : [];
  });
}

// 학생이 인정 트랙을 고를 수 있는 과목이면 그 트랙 목록, 아니면 빈 목록
// 이미 취득했거나 수강 중인 과목은 성적표의 인정 트랙을 그대로 쓰므로 고를 수 없음
export async function selectableTracks(conn, { roadmapId, accountId, courseId }) {
  const tracks = await recognizingTracks(conn, roadmapId, courseId);
  if (tracks.length < 2) return [];
  const [taken] = summarizeRecords((await loadRecords(conn, accountId)).filter((r) => r.courseId === courseId));
  if (taken && taken.status !== "FAILED") return [];
  return tracks.map((t) => ({ ...t, id: String(t.id) }));
}

// 로드맵 카드 전체(학기 순서대로)
async function loadRoadmapItems(conn, roadmapId) {
  return (
    await conn.execute(
      `SELECT i.id AS "itemId", i.kind AS "kind", i.course_id AS "courseId", i.is_retake AS "isRetake",
              i.is_completed AS "isCompleted", i.recognized_track_id AS "recognizedTrackId", c.code AS "code", c.name AS "name", c.credits AS "credits",
              c.liberal_category AS "liberalCategory", c.liberal_area AS "liberalArea"
         FROM roadmap_items i
         JOIN roadmap_terms t ON t.id = i.term_id
         LEFT JOIN courses c ON c.id = i.course_id
        WHERE i.roadmap_id = :roadmapId
        ORDER BY t.plan_year, CASE t.term_code WHEN '1' THEN 1 WHEN 'SUMMER' THEN 2 WHEN 'SANGSANG' THEN 3 WHEN '2' THEN 4 ELSE 5 END,
                 i.sort_order, i.id`,
      { roadmapId },
    )
  ).rows;
}

// 로드맵 교과 카드에 주어진 트랙들의 인정 규칙을 붙임
async function plannedCoursesFor(conn, items, trackIds) {
  const courseItems = items.filter((i) => i.kind === "COURSE");
  const rules = await loadTrackRules(conn, trackIds, [...new Set(courseItems.map((i) => i.courseId))]);
  return courseItems.map((i) => ({
    ...i,
    itemId: String(i.itemId),
    rules: rules.filter((r) => r.courseId === i.courseId).map((r) => ({ trackId: r.trackId, category: r.category })),
  }));
}

// 트랙별 전공필수 과목(권장 학년은 그 트랙 기준, 책자에 표시가 없으면 null)과 전공기초 과목 ID
async function loadTrackCourses(conn, trackIds) {
  const requiredCourses = {};
  const basicCourses = {};
  for (const r of await loadTrackRules(conn, trackIds)) {
    if (r.category === "MAJOR_BASIC") (basicCourses[r.trackId] ??= []).push(r.courseId);
    if (r.category !== "MAJOR_REQUIRED") continue;
    (requiredCourses[r.trackId] ??= []).push({
      courseId: r.courseId, code: r.code, name: r.name, credits: r.credits, recommendedYear: r.recommendedYear ?? null,
    });
  }
  return { requiredCourses, basicCourses };
}

// 로드맵 한 개의 졸업 계산 입력. 본인 로드맵이 아니면 404
async function loadRoadmapInput(conn, roadmapId, accountId) {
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

  const items = await loadRoadmapItems(conn, roadmapId);
  const trackIds = tracks.map((t) => t.id);
  const plannedCourses = await plannedCoursesFor(conn, items, trackIds);
  const { requiredCourses, basicCourses } = await loadTrackCourses(conn, trackIds);

  const points = pointsFor(account, extracurricular, requirements.points);
  return {
    roadmap: { id: String(roadmap.id), tracks: tracks.map((t) => ({ id: String(t.id), name: t.name })) },
    items,
    input: { requirements, tracks, records, plannedCourses, requiredCourses, basicCourses, points },
    basis: basisOf(account, reqRows),
  };
}

// 로드맵 한 개의 졸업 계산 전체. 본인 로드맵이 아니면 404
export async function evaluateRoadmap(conn, roadmapId, accountId) {
  const { roadmap, items, input, basis } = await loadRoadmapInput(conn, roadmapId, accountId);
  const result = computeGraduation(input);

  // 로드맵 진행률: 완료 체크했거나, 교과 카드면 공식 이수 원장에서 취득이 확인된 카드
  const earned = new Set(result.official.filter((c) => c.status === "EARNED").map((c) => c.courseId));
  const completed = items.filter((i) => i.isCompleted || (i.kind === "COURSE" && earned.has(i.courseId))).length;

  return {
    roadmap,
    result,
    points: input.points,
    completion: { totalItems: items.length, completedItems: completed, rate: items.length ? Math.round((completed / items.length) * 100) : 0 },
    basis,
  };
}

// 인정 트랙 바꿔 보기(RESULT-01). moves: [{ courseId, trackId }], 비어 있으면 옮길 수 있는 과목과 지금 판정만
// 학교 신청은 재학생의 실제 1·2트랙 사이에서만 되므로 로드맵 조합이 실제 트랙과 다르거나 졸업생이면 옮길 수 있는 과목 없음
// 원장과 로드맵은 바꾸지 않음
export async function simulateRecognition(conn, roadmapId, accountId, moves) {
  const { roadmap, input, basis } = await loadRoadmapInput(conn, roadmapId, accountId);
  const [me] = (
    await conn.execute(
      `SELECT role AS "role", actual_primary_track_id AS "primaryId", actual_secondary_track_id AS "secondaryId"
         FROM accounts WHERE id = :accountId`,
      { accountId },
    )
  ).rows;
  const sameTracks = input.tracks.every((t) => t.id === me.primaryId || t.id === me.secondaryId);
  const rules = me.role === "STUDENT" && sameTracks
    ? await loadTrackRules(conn, input.tracks.map((t) => t.id), [...new Set(input.records.map((r) => r.courseId))])
    : [];
  const courses = movableCourses({ ...input, rules });
  const moved = moves.map(({ courseId, trackId }, i) => {
    const course = courses.find((c) => c.courseId === courseId && c.to.trackId === trackId);
    if (!course) {
      throw badRequest("인정 트랙을 바꿔 볼 수 없는 과목입니다.", [
        { field: `moves.${i}`, message: "본인이 이수했거나 수강 중이고 로드맵의 두 트랙이 모두 인정하는 과목을 다른 트랙으로만 옮길 수 있습니다." },
      ]);
    }
    return course;
  });
  return { roadmap, courses, result: compareRecognition(input, moved), basis };
}

// 졸업 요건 근거(진행률, 졸업 시뮬레이션, 트랙 변경 공용). 맞는 요건이 없으면 null
function basisOf(account, reqRows) {
  if (reqRows.length === 0) return null;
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
}

// 트랙 변경 시뮬레이션(EXPL-04). 3~7학기 재학생만. roadmapId 를 주면 그 로드맵의 교과 카드를 계획으로 함께 계산
// 원장, 실제 트랙, 로드맵은 바꾸지 않음
export async function simulateTrackChange(conn, accountId, { newPrimaryTrackId, newSecondaryTrackId, roadmapId }) {
  const account = await loadAccount(conn, accountId);
  const ordinal = currentOrdinal(account);
  if (ordinal == null || ordinal < TRACK_CHANGE_TERMS.from || ordinal > TRACK_CHANGE_TERMS.to) {
    throw unprocessable(
      "TRACK_CHANGE_NOT_ALLOWED",
      `트랙 변경은 ${TRACK_CHANGE_TERMS.from}~${TRACK_CHANGE_TERMS.to}학기 재학생만 할 수 있습니다(학업이수가이드 기준).`,
      { currentTermOrdinal: ordinal },
    );
  }

  const [me] = (
    await conn.execute(
      `SELECT a.actual_primary_track_id AS "primaryId", p.name AS "primaryName",
              a.actual_secondary_track_id AS "secondaryId", s.name AS "secondaryName"
         FROM accounts a
         LEFT JOIN tracks p ON p.id = a.actual_primary_track_id
         LEFT JOIN tracks s ON s.id = a.actual_secondary_track_id
        WHERE a.id = :accountId`,
      { accountId },
    )
  ).rows;
  if (me.primaryId == null || me.secondaryId == null) {
    throw unprocessable("NO_CURRENT_TRACKS", "학적에 지금 1·2트랙이 없어 트랙 변경을 계산할 수 없습니다.");
  }
  const currentTracks = [
    { id: me.primaryId, name: me.primaryName },
    { id: me.secondaryId, name: me.secondaryName },
  ];

  const ids = [newPrimaryTrackId, newSecondaryTrackId];
  const found = (
    await conn.execute(`SELECT id AS "id", name AS "name" FROM tracks WHERE id IN (:a, :b)`, { a: ids[0], b: ids[1] })
  ).rows;
  if (found.length !== 2) throw notFound("트랙을 찾을 수 없습니다.");
  const newTracks = ids.map((id) => found.find((t) => t.id === id));
  if (new Set([...ids, me.primaryId, me.secondaryId]).size === 2) {
    throw unprocessable("SAME_TRACKS", "지금 트랙과 같은 조합입니다. 바꿀 트랙을 골라 주세요.");
  }

  let items = [];
  if (roadmapId != null) {
    const [own] = (
      await conn.execute(`SELECT id AS "id" FROM roadmaps WHERE id = :roadmapId AND owner_id = :accountId`, { roadmapId, accountId })
    ).rows;
    if (!own) throw notFound("로드맵을 찾을 수 없습니다.");
    items = await loadRoadmapItems(conn, roadmapId);
  }

  const reqRows = await loadRequirementRows(conn, account);
  const requirements = buildRequirements(reqRows);
  const records = await loadRecords(conn, accountId);
  const trackIds = [...new Set([...currentTracks, ...newTracks].map((t) => t.id))];
  const result = compareTrackChange({
    requirements,
    currentTracks,
    newTracks,
    records,
    plannedCourses: await plannedCoursesFor(conn, items, trackIds),
    ...(await loadTrackCourses(conn, trackIds)),
  });

  return {
    currentTermOrdinal: ordinal,
    remainingTerms: Math.max(0, 8 - ordinal),
    currentTracks,
    newTracks,
    roadmapId: roadmapId == null ? null : String(roadmapId),
    result,
    basis: basisOf(account, reqRows),
  };
}
