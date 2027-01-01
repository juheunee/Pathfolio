// 학사 기준 데이터 조회: 학부, 트랙, 트랙별 과목, 과목 검색, 비교과·학사제도·직무 목록, 1·2트랙 조합 비교(EXPL-01~03, ROAD-01 검색 패널, S-16)
// 모두 로그인 필요(IA: 로그인 전에는 로그인 화면만). 공식 자료와 시연용 생성 행은 isSample, sourceNote 로 구분
import { Router } from "express";
import { z } from "zod";
import { query, withConnection } from "../db.js";
import { requireAuth } from "../auth.js";
import { badRequest, notFound, parseOrThrow } from "../errors.js";
import { idField, toId } from "../roadmap-store.js";
import { latestRecord } from "../plan-check.js";

// /api/v1 에 바로 연결하므로 router.use 대신 경로마다 로그인 검사(다른 주소의 404 를 401 로 바꾸지 않게)
export const catalogRouter = Router();

const CATEGORIES = ["MAJOR_BASIC", "MAJOR_REQUIRED", "MAJOR_ELECTIVE"];
const LIBERAL_CATEGORIES = ["LIBERAL_REQUIRED", "LIBERAL_DISTRIBUTION", "LIBERAL_GENERAL"];
// 선택필수교양의 배분이수 영역 5개
const LIBERAL_AREAS = ["인문학적 상상력", "사회과학적 상상력", "과학기술 상상력", "예술과 스포츠 상상력", "융합적 상상력"];
const TERM_CODES = ["1", "2", "SUMMER", "WINTER", "SANGSANG"];
const str = (v) => (v == null ? null : String(v));

// IN (:b0, :b1, ...) 자리와 값. ids 가 비면 호출하지 않음
function inList(prefix, ids) {
  const binds = Object.fromEntries(ids.map((id, i) => [`${prefix}${i}`, id]));
  return { sql: ids.map((_, i) => `:${prefix}${i}`).join(", "), binds };
}

const TRACK_SELECT = `
  SELECT t.id AS "id", t.code AS "code", t.name AS "name", t.former_name AS "formerName",
         t.education_goal AS "educationGoal", t.career_summary AS "careerSummary",
         t.is_sample AS "isSample", t.source_note AS "sourceNote",
         d.id AS "departmentId", d.name AS "departmentName", d.college_name AS "collegeName"
    FROM tracks t JOIN departments d ON d.id = t.department_id`;

const toTrack = (t) => ({
  id: String(t.id),
  code: t.code,
  name: t.name,
  formerName: t.formerName,
  department: { id: String(t.departmentId), name: t.departmentName, collegeName: t.collegeName },
  educationGoal: t.educationGoal,
  careerSummary: t.careerSummary,
  isSample: t.isSample,
  sourceNote: t.sourceNote,
});

async function findTrack(conn, trackId) {
  const [t] = (await conn.execute(`${TRACK_SELECT} WHERE t.id = :trackId`, { trackId })).rows;
  if (!t) throw notFound("트랙을 찾을 수 없습니다.");
  return toTrack(t);
}

// 과목별 개설 학기 { courseId: [{ termCode, academicYear, isSample }] }
async function loadOfferedTerms(conn, courseIds) {
  const map = Object.fromEntries(courseIds.map((id) => [id, []]));
  if (courseIds.length === 0) return map;
  const list = inList("c", courseIds);
  const r = await conn.execute(
    `SELECT course_id AS "courseId", term_code AS "termCode", academic_year AS "academicYear", is_sample AS "isSample"
       FROM course_offered_terms WHERE course_id IN (${list.sql})
      ORDER BY course_id, academic_year NULLS FIRST, term_code`,
    list.binds,
  );
  for (const o of r.rows) map[o.courseId].push({ termCode: o.termCode, academicYear: o.academicYear, isSample: o.isSample });
  return map;
}

// 해마다 같은 개설 패턴(없으면 연도별 개설 기록) 기준으로 그 학기 개설 여부: OFFERED, NOT_OFFERED, UNKNOWN(자료 없음)
function offeringStatus(offeredTerms, termCode) {
  const pattern = offeredTerms.filter((o) => o.academicYear == null);
  const basis = pattern.length > 0 ? pattern : offeredTerms;
  if (basis.some((o) => o.termCode === termCode)) return "OFFERED";
  // 연도별 기록은 1, 2학기 책자에서 옮긴 것이라 계절학기, 상상더학기는 기록이 없어도 판단하지 않음
  return pattern.length > 0 || (basis.length > 0 && ["1", "2"].includes(termCode)) ? "NOT_OFFERED" : "UNKNOWN";
}

// 본인 이수 기록 중 과목별 가장 최근 기록 { courseId: { gradeLetter, takenYear, termCode, earnedCredits } }
async function loadMyRecords(conn, accountId, courseIds) {
  if (courseIds.length === 0) return {};
  const list = inList("c", courseIds);
  const r = await conn.execute(
    `SELECT course_id AS "courseId", taken_year AS "takenYear", term_code AS "termCode",
            grade_letter AS "gradeLetter", earned_credits AS "earnedCredits"
       FROM academic_records WHERE account_id = :accountId AND course_id IN (${list.sql})`,
    { accountId, ...list.binds },
  );
  const byCourse = {};
  for (const rec of r.rows) (byCourse[rec.courseId] ??= []).push(rec);
  return Object.fromEntries(
    Object.entries(byCourse).map(([courseId, recs]) => {
      const { takenYear, termCode, gradeLetter, earnedCredits } = latestRecord(recs);
      return [courseId, { takenYear, termCode, gradeLetter, earnedCredits }];
    }),
  );
}

// 트랙의 과목과 인정 구분. catalogYear 를 생략하면 그 트랙의 가장 최근 교육과정 연도
async function loadTrackCourses(conn, trackId, catalogYear) {
  let catYear = catalogYear ?? null;
  if (catYear == null) {
    const [row] = (
      await conn.execute(`SELECT MAX(catalog_year) AS "maxYear" FROM track_course_rules WHERE track_id = :trackId`, { trackId })
    ).rows;
    catYear = row.maxYear;
  }
  if (catYear == null) return { catalogYear: null, courses: [] };
  const r = await conn.execute(
    `SELECT c.id AS "id", c.code AS "code", c.name AS "name", c.credits AS "credits",
            c.is_industry_project AS "isIndustryProject", c.is_sample AS "isSample", c.source_note AS "sourceNote",
            r.recognition_category AS "recognitionCategory", r.recommended_year AS "recommendedYear",
            r.recommended_term_code AS "recommendedTermCode", r.is_sample AS "ruleIsSample",
            r.source_note AS "ruleSourceNote"
       FROM track_course_rules r JOIN courses c ON c.id = r.course_id
      WHERE r.track_id = :trackId AND r.catalog_year = :catYear
      ORDER BY CASE r.recognition_category WHEN 'MAJOR_BASIC' THEN 1 WHEN 'MAJOR_REQUIRED' THEN 2 ELSE 3 END,
               r.recommended_year NULLS LAST, c.code`,
    { trackId, catYear },
  );
  return { catalogYear: catYear, courses: r.rows };
}

const toCourse = (c, offeredTerms) => ({
  id: String(c.id),
  code: c.code,
  name: c.name,
  credits: c.credits,
  isIndustryProject: c.isIndustryProject,
  offeredTerms,
  isSample: c.isSample,
  sourceNote: c.sourceNote,
});

// GET /api/v1/departments: 학부 목록(단과대학, 트랙 수)
catalogRouter.get("/departments", requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT d.id AS "id", d.name AS "name", d.college_name AS "collegeName", d.is_sample AS "isSample",
            d.source_note AS "sourceNote", (SELECT COUNT(*) FROM tracks t WHERE t.department_id = d.id) AS "trackCount"
       FROM departments d ORDER BY d.college_name, d.name`,
  );
  res.json({ items: rows.map((d) => ({ ...d, id: String(d.id) })), nextCursor: null });
});

// GET /api/v1/tracks?departmentId=: 트랙 목록(학부별로 거를 수 있음). 시연 범위가 10개 안팎이라 한 번에 반환
catalogRouter.get("/tracks", requireAuth, async (req, res) => {
  const { departmentId } = parseOrThrow(z.object({ departmentId: idField.optional() }), req.query);
  const rows = await query(
    `${TRACK_SELECT} WHERE (:departmentId IS NULL OR t.department_id = :departmentId) ORDER BY d.college_name, d.name, t.id`,
    { departmentId: departmentId ?? null },
  );
  res.json({ items: rows.map(toTrack), nextCursor: null });
});

// GET /api/v1/tracks/:trackId: 트랙 한 개
catalogRouter.get("/tracks/:trackId", requireAuth, async (req, res) => {
  const trackId = toId(req.params.trackId);
  res.json(await withConnection((conn) => findTrack(conn, trackId)));
});

// GET /api/v1/tracks/:trackId/courses?catalogYear=: 트랙 분석(S-07). 인정 구분별 과목과 내 이수 여부
catalogRouter.get("/tracks/:trackId/courses", requireAuth, async (req, res) => {
  const trackId = toId(req.params.trackId);
  const { catalogYear } = parseOrThrow(
    z.object({ catalogYear: z.coerce.number().int().min(2000).max(2100).optional() }),
    req.query,
  );

  const result = await withConnection(async (conn) => {
    const track = await findTrack(conn, trackId);
    const { catalogYear: year, courses } = await loadTrackCourses(conn, trackId, catalogYear);
    const ids = courses.map((c) => c.id);
    const offered = await loadOfferedTerms(conn, ids);
    const mine = await loadMyRecords(conn, req.accountId, ids);
    return {
      track,
      catalogYear: year,
      items: courses.map((c) => ({
        ...toCourse(c, offered[c.id]),
        recognitionCategory: c.recognitionCategory,
        recommendedYear: c.recommendedYear,
        recommendedTermCode: c.recommendedTermCode,
        ruleIsSample: c.ruleIsSample,
        ruleSourceNote: c.ruleSourceNote,
        myRecord: mine[c.id] ?? null,
      })),
    };
  });
  res.json(result);
});

// GET /api/v1/courses: 교과목 검색(S-16, 로드맵 편집기 검색 패널). id 순 커서 페이지
// termCode 가 1, 2학기면 해마다 같은 개설 패턴(없으면 연도별 개설 기록)에 그 학기가 있는 과목만, 개설 자료가 없는 과목은 UNKNOWN 으로 남김
// 계절학기, 상상더학기는 개설 자료가 없어 거르지 않음
const courseSearchSchema = z.object({
  query: z.string().trim().max(50).optional(),
  trackId: idField.optional(),
  category: z.enum([...CATEGORIES, ...LIBERAL_CATEGORIES]).optional(),
  liberalArea: z.enum(LIBERAL_AREAS).optional(),
  credits: z.coerce.number().int().min(0).max(30).optional(),
  termCode: z.enum(TERM_CODES).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: idField.optional(),
});

catalogRouter.get("/courses", requireAuth, async (req, res) => {
  const p = parseOrThrow(courseSearchSchema, req.query);
  const binds = {
    q: p.query ? p.query.toLowerCase() : null,
    trackId: p.trackId ?? null,
    category: p.category ?? null,
    liberalArea: p.liberalArea ?? null,
    credits: p.credits ?? null,
    termCode: p.termCode ?? null,
  };
  const filterSql = `(:q IS NULL OR INSTR(LOWER(c.name), :q) > 0 OR INSTR(LOWER(c.code), :q) > 0)
          AND (:credits IS NULL OR c.credits = :credits)
          AND (:liberalArea IS NULL OR c.liberal_area = :liberalArea)
          AND ((:trackId IS NULL AND (:category IS NULL OR c.liberal_category = :category)) OR EXISTS (
                SELECT 1 FROM track_course_rules r
                 WHERE r.course_id = c.id
                   AND (:trackId IS NULL OR r.track_id = :trackId)
                   AND (:category IS NULL OR r.recognition_category = :category)))
          AND (:termCode IS NULL OR :termCode NOT IN ('1', '2')
               OR NOT EXISTS (SELECT 1 FROM course_offered_terms o WHERE o.course_id = c.id)
               OR EXISTS (SELECT 1 FROM course_offered_terms o
                           WHERE o.course_id = c.id AND o.term_code = :termCode
                             AND (o.academic_year IS NULL OR NOT EXISTS (
                                  SELECT 1 FROM course_offered_terms p WHERE p.course_id = c.id AND p.academic_year IS NULL))))`;

  const result = await withConnection(async (conn) => {
    const r = await conn.execute(
      `SELECT c.id AS "id", c.code AS "code", c.name AS "name", c.credits AS "credits",
              c.is_industry_project AS "isIndustryProject", c.is_sample AS "isSample", c.source_note AS "sourceNote",
              c.liberal_category AS "liberalCategory", c.liberal_area AS "liberalArea"
         FROM courses c
        WHERE c.id > :afterId
          AND ${filterSql}
        ORDER BY c.id
        FETCH FIRST :lim ROWS ONLY`,
      { ...binds, afterId: p.cursor ?? 0, lim: p.limit },
    );
    const count = await conn.execute(`SELECT COUNT(*) AS "n" FROM courses c WHERE ${filterSql}`, binds);
    const ids = r.rows.map((c) => c.id);
    const offered = await loadOfferedTerms(conn, ids);

    // 과목마다 어느 트랙에서 무엇으로, 몇 학년 권장으로 인정되는지(가장 최근 교육과정 연도). 권장 학년은 트랙마다 다를 수 있음
    const recognitions = Object.fromEntries(ids.map((id) => [id, []]));
    if (ids.length > 0) {
      const list = inList("c", ids);
      const rr = await conn.execute(
        `SELECT r.course_id AS "courseId", t.id AS "trackId", t.code AS "trackCode", t.name AS "trackName",
                r.recognition_category AS "category", r.recommended_year AS "recommendedYear"
           FROM track_course_rules r JOIN tracks t ON t.id = r.track_id
          WHERE r.course_id IN (${list.sql})
            AND r.catalog_year = (SELECT MAX(r2.catalog_year) FROM track_course_rules r2 WHERE r2.track_id = r.track_id)
          ORDER BY r.course_id, t.id`,
        list.binds,
      );
      for (const x of rr.rows) {
        recognitions[x.courseId].push({ trackId: String(x.trackId), trackCode: x.trackCode, trackName: x.trackName, category: x.category,
          recommendedYear: x.recommendedYear ?? null });
      }
    }
    const mine = await loadMyRecords(conn, req.accountId, ids);

    return {
      items: r.rows.map((c) => ({
        ...toCourse(c, offered[c.id]),
        liberalCategory: c.liberalCategory,
        liberalArea: c.liberalArea,
        recognitions: recognitions[c.id],
        offeringStatus: p.termCode ? offeringStatus(offered[c.id], p.termCode) : null,
        myRecord: mine[c.id] ?? null,
      })),
      nextCursor: r.rows.length === p.limit ? str(r.rows.at(-1).id) : null,
      totalCount: count.rows[0].n,
    };
  });
  res.json(result);
});

// GET /api/v1/extracurricular-programs?query=&categoryId=: 비교과 카드로 추가할 프로그램 목록. id 는 카드 추가의 programId
catalogRouter.get("/extracurricular-programs", requireAuth, async (req, res) => {
  const p = parseOrThrow(
    z.object({ query: z.string().trim().max(50).optional(), categoryId: idField.optional() }),
    req.query,
  );
  const rows = await query(
    `SELECT p.id AS "id", p.name AS "name", c.id AS "categoryId", c.name AS "categoryName", p.points AS "points",
            p.offered_term AS "offeredTerm", p.is_sample AS "isSample", p.source_note AS "sourceNote"
       FROM extracurricular_programs p JOIN extracurricular_categories c ON c.id = p.category_id
      WHERE (:q IS NULL OR INSTR(LOWER(p.name), :q) > 0)
        AND (:categoryId IS NULL OR c.id = :categoryId)
      ORDER BY c.name, p.name, p.id`,
    { q: p.query ? p.query.toLowerCase() : null, categoryId: p.categoryId ?? null },
  );
  res.json({ items: rows.map((r) => ({ ...r, id: String(r.id), categoryId: String(r.categoryId) })), nextCursor: null });
});

// GET /api/v1/academic-programs: 학사제도 카드로 추가할 제도 목록. id 는 카드 추가의 academicProgramId
catalogRouter.get("/academic-programs", requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT id AS "id", name AS "name", program_type AS "programType", description AS "description",
            is_sample AS "isSample", source_note AS "sourceNote"
       FROM academic_programs ORDER BY id`,
  );
  res.json({ items: rows.map((r) => ({ ...r, id: String(r.id) })), nextCursor: null });
});

// GET /api/v1/jobs: 희망 직무 목록. id 는 로드맵 저장과 공개 로드맵 목록 필터의 jobId
catalogRouter.get("/jobs", requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT id AS "id", name AS "name", category AS "category", is_sample AS "isSample" FROM jobs ORDER BY category, name`,
  );
  res.json({ items: rows.map((r) => ({ ...r, id: String(r.id) })), nextCursor: null });
});

// GET /api/v1/track-comparisons?firstTrackId=&secondTrackId=: 1·2트랙 조합 비교(S-08, EXPL-03)
// sameDepartment, sameCollege 값을 돌려주고 같은/다른 학부 조합 문구는 화면이 표시
catalogRouter.get("/track-comparisons", requireAuth, async (req, res) => {
  const { firstTrackId, secondTrackId } = parseOrThrow(
    z.object({ firstTrackId: idField, secondTrackId: idField }),
    req.query,
  );
  if (firstTrackId === secondTrackId) {
    throw badRequest("입력값을 확인해 주세요.", [{ field: "secondTrackId", message: "1트랙과 2트랙은 달라야 합니다." }]);
  }

  const result = await withConnection(async (conn) => {
    const [first, second] = [await findTrack(conn, firstTrackId), await findTrack(conn, secondTrackId)];

    const summarize = async (track) => {
      const { catalogYear, courses } = await loadTrackCourses(conn, Number(track.id));
      const byCategory = Object.fromEntries(
        CATEGORIES.map((cat) => {
          const list = courses.filter((c) => c.recognitionCategory === cat);
          return [
            cat,
            {
              courseCount: list.length,
              credits: list.reduce((s, c) => s + c.credits, 0),
              courses: list.map((c) => ({ id: String(c.id), code: c.code, name: c.name, credits: c.credits })),
            },
          ];
        }),
      );
      return { track, catalogYear, byCategory, courseIds: courses.map((c) => String(c.id)) };
    };
    const a = await summarize(first);
    const b = await summarize(second);

    // 두 트랙 모두에 있는 과목: 한 트랙에만 인정되고 총학점에 한 번만 셈
    const inB = new Set(b.courseIds);
    const shared = Object.values(a.byCategory)
      .flatMap((x) => x.courses)
      .filter((c) => inB.has(c.id));

    // 트랙별 졸업 요건(계정 입학년도 이하 기준 중 가장 최근 행). 맞는 기준이 없으면 빈 목록(다른 학번 기준은 보여 주지 않음)
    const [me] = (
      await conn.execute(
        `SELECT a.admission_year AS "admissionYear", d.college_name AS "collegeName", d.name AS "departmentName"
           FROM accounts a LEFT JOIN departments d ON d.id = a.department_id WHERE a.id = :accountId`,
        { accountId: req.accountId },
      )
    ).rows;
    const trackRequirements = (
      await conn.execute(
        `SELECT target_key AS "targetKey", required_value AS "requiredValue", curriculum_type AS "curriculumType",
                admission_year_from AS "admissionYearFrom", is_sample AS "isSample", source_note AS "sourceNote"
           FROM graduation_requirements
          WHERE requirement_type = 'TRACK_CREDITS'
            AND admission_year_from = (
                  SELECT MAX(admission_year_from) FROM graduation_requirements
                   WHERE requirement_type = 'TRACK_CREDITS'
                     AND (:admissionYear IS NULL OR admission_year_from <= :admissionYear))`,
        { admissionYear: me?.admissionYear ?? null },
      )
    ).rows;

    // 1트랙은 입학한 단과대학 트랙 중에서(상상력인재학부는 전체). 학적 정보가 없으면 판단하지 않음(null)
    const firstTrackAllowed =
      me?.collegeName == null ? null : me.departmentName === "상상력인재학부" || me.collegeName === first.department.collegeName;

    const strip = ({ courseIds, ...rest }) => rest;
    return {
      first: strip(a),
      second: strip(b),
      sameDepartment: first.department.id === second.department.id,
      sameCollege: first.department.collegeName === second.department.collegeName,
      sharedCourses: shared,
      trackRequirements,
      firstTrackAllowed,
    };
  });
  res.json(result);
});
