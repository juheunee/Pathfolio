// 2026-2 실제 개설 과목에만 붙이는 가상 분반. 시간은 서울 자정 이후 분.
import { pathToFileURL } from "node:url";
import { initPool, closePool, inTransaction } from "../src/db.js";
import { newIdBind } from "../src/roadmap-store.js";

const source = "Pathfolio sample 2026-12-26 · 2026-2 개설 기록 기반 가상 분반·시간·등록";
const term = { year: 2026, termCode: "2" };
const sections = [
  ["GEN0736", "01", [[1, 540, 615], [4, 540, 615]]],
  ["GEN0738", "01", [[2, 600, 650], [2, 660, 710], [5, 600, 650]]],
  ["GEN0738", "02", [[2, 780, 830], [2, 840, 890], [5, 780, 830]]],
  ["V024005", "01", [[1, 900, 975], [3, 900, 975]]],
  ["V021006", "01", [[2, 810, 885], [4, 810, 885]]],
  ["V020017", "01", [[2, 900, 975], [4, 900, 975]]],
  ["V020019", "01", [[1, 810, 885], [3, 810, 885]]],
  ["GEN0924", "01", [[1, 810, 885], [3, 810, 885]]],
  ["CTE0002", "01", [[2, 600, 650], [5, 600, 650], [5, 660, 710]]],
  ["GEN0739", "01", [[1, 630, 705], [4, 630, 705]]],
];
// demo 계정의 과목은 seed.js 의 2026-2 수강 중 기록과 같아야 함
const students = [
  ["demo-enrolled", 3, ["GEN0736-01", "GEN0738-01", "V024005-01", "V021006-01", "V020017-01", "V020019-01"]],
  ["demo-freshman", 1, ["GEN0736-01", "GEN0738-02", "GEN0924-01", "CTE0002-01"]],
  ["sample-001", 1, ["GEN0736-01", "GEN0738-01", "GEN0924-01", "GEN0739-01"]],
];

async function insertId(conn, sql, binds) {
  const result = await conn.execute(sql + " RETURNING id INTO :newId", { ...binds, newId: newIdBind() });
  return result.outBinds.newId[0];
}

export async function seedTimetables(conn) {
  const existing = await conn.execute(
    "SELECT COUNT(*) AS \"n\" FROM timetables WHERE source_note = :source", { source },
  );
  if (existing.rows[0].n === students.length) return;
  if (existing.rows[0].n) throw new Error("시연 시간표가 일부만 있습니다. 기존 자료를 확인하세요.");

  const catalog = new Map();
  for (const [code, sectionNo, times] of sections) {
    const [course] = (await conn.execute(
      `SELECT c.id AS "id" FROM courses c JOIN course_offered_terms o ON o.course_id = c.id
        WHERE c.code = :code AND o.academic_year = :year AND o.term_code = :termCode`,
      { code, ...term },
    )).rows;
    if (!course) throw new Error(`2026-2 개설 자료 없음: ${code}`);
    const sectionId = await insertId(conn,
      `INSERT INTO course_sections (course_id, academic_year, term_code, section_no, expected_sessions, is_sample, source_note)
       VALUES (:courseId, :year, :termCode, :sectionNo, :sessions, TRUE, :source)`,
      { courseId: course.id, ...term, sectionNo, sessions: times.length, source });
    await conn.executeMany(
      `INSERT INTO section_times (section_id, day_of_week, start_minute, end_minute) VALUES (:1, :2, :3, :4)`,
      times.map((time) => [sectionId, ...time]),
    );
    catalog.set(code + "-" + sectionNo, { courseId: course.id, sectionId, times });
  }
  for (const [login, grade, keys] of students) {
    const [student] = (await conn.execute(
      `SELECT id AS "id" FROM accounts WHERE login_id = :login AND role = 'STUDENT' AND is_sample = TRUE
        AND grade_level = :grade AND current_term_code = :termCode`,
      { login, grade, termCode: term.termCode },
    )).rows;
    if (!student) throw new Error("시연 학생의 학적을 확인하세요.");
    const timetableId = await insertId(conn,
      `INSERT INTO timetables (account_id, academic_year, term_code, expected_courses, is_sample, source_note)
       VALUES (:accountId, :year, :termCode, :countCourses, TRUE, :source)`,
      { accountId: student.id, ...term, countCourses: keys.length, source });
    const occupied = [];
    for (const key of keys) {
      const { courseId, sectionId, times } = catalog.get(key);
      for (const [day, start, end] of times) {
        if (occupied.some(([d, s, e]) => d === day && s < end && start < e)) throw new Error("시연 수업 시간 중복");
        occupied.push([day, start, end]);
      }
      const result = await conn.execute(
        `INSERT INTO timetable_enrollments (timetable_id, course_id, section_id, academic_year, term_code)
         SELECT :timetableId, :courseId, :sectionId, :year, :termCode FROM dual WHERE NOT EXISTS (
           SELECT 1 FROM academic_records WHERE account_id = :accountId AND course_id = :courseId AND grade_letter IS NOT NULL)`,
        { timetableId, courseId, sectionId, ...term, accountId: student.id },
      );
      if (!result.rowsAffected) throw new Error(`이미 성적이 나온 과목과 시연 수업 중복: ${key}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await initPool();
  try {
    await inTransaction(seedTimetables);
    console.log("2026-2 시연 시간표 확인 완료");
  } finally {
    await closePool();
  }
}
