import { notFound } from "./errors.js";

// 계정에는 현재 학년도 정보가 없어 시연 학기를 명시한다. 다른 학기에 동의를 승계하지 않는다.
export const currentTerm = { academicYear: 2026, termCode: "2" };
const scope = `${currentTerm.academicYear}-${currentTerm.termCode}`;

export const sharingColumns = `f.requester_id AS "sender",
  f.requester_timetable_term AS "sentTerm", f.addressee_timetable_term AS "receivedTerm"`;

export function sharingState(row, viewer) {
  const sender = row.sender === viewer;
  const sharingWithFriend = (sender ? row.sentTerm : row.receivedTerm) === scope;
  const sharedByFriend = (sender ? row.receivedTerm : row.sentTerm) === scope;
  return { sharingWithFriend, sharedByFriend, canView: sharedByFriend, canCompare: sharingWithFriend && sharedByFriend };
}

// 관계 ID에서 상대 계정을 결정한다. 공유 상태와 실제 시간표에 같은 조건을 사용한다.
export const accepted = `FROM friendships f JOIN accounts a
  ON a.id = CASE WHEN f.requester_id = :viewer THEN f.addressee_id ELSE f.requester_id END
  WHERE f.id = :friendId AND f.status = 'ACCEPTED' AND :viewer IN (f.requester_id, f.addressee_id)
    AND a.status = 'ACTIVE' AND a.role IN ('STUDENT','ALUMNI')`;

export async function timetableSharing(conn, viewer, friendId, enabled) {
  const write = enabled !== undefined;
  const [row] = (await conn.execute(
    `SELECT ${sharingColumns} ${accepted} ${write ? "FOR UPDATE OF f.status" : ""}`,
    { viewer, friendId },
  )).rows;
  if (!row) throw notFound();
  if (write) {
    const sender = row.sender === viewer;
    const side = sender ? "requester" : "addressee";
    const term = enabled ? scope : null;
    await conn.execute(
      `UPDATE friendships SET ${side}_timetable_term = :term, ${side}_timetable_at = SYSTIMESTAMP
        WHERE id = :friendId`,
      { term, friendId },
    );
    row[sender ? "sentTerm" : "receivedTerm"] = term;
  }
  return { friendshipId: String(friendId), ...currentTerm, ...sharingState(row, viewer) };
}

const hhmm = (minute) => [Math.floor(minute / 60), minute % 60].map((v) => String(v).padStart(2, "0")).join(":");

export async function readTimetable(conn, viewer, friendId) {
  // 같은 SELECT에서 권한 확인과 조회를 마쳐, 비공개(0행)와 시간표 미보유(외부 조인)를 구별한다.
  const owner = friendId
    ? `SELECT a.id ${accepted} AND
       CASE WHEN f.requester_id = :viewer THEN f.addressee_timetable_term ELSE f.requester_timetable_term END = :scope`
    : "SELECT :viewer AS id FROM dual";
  const { rows } = await conn.execute(
    `SELECT t.expected_courses AS "expected", t.is_sample AS "sample",
            s.id AS "sectionId", s.section_no AS "sectionNo", s.expected_sessions AS "sessions",
            s.is_sample AS "sectionSample", c.id AS "courseId", c.code AS "code", c.name AS "name",
            st.day_of_week AS "day", st.start_minute AS "startMinute", st.end_minute AS "endMinute"
       FROM (${owner}) recipient
       LEFT JOIN timetables t ON t.account_id = recipient.id AND t.academic_year = :academicYear AND t.term_code = :termCode
       LEFT JOIN timetable_enrollments e ON e.timetable_id = t.id
       LEFT JOIN course_sections s ON s.id = e.section_id
       LEFT JOIN courses c ON c.id = s.course_id
       LEFT JOIN section_times st ON st.section_id = s.id
      ORDER BY c.code, st.day_of_week, st.start_minute`,
    { viewer, ...currentTerm, ...(friendId && { friendId, scope }) },
  );
  if (!rows.length) throw notFound();
  const { expected } = rows[0];
  if (expected === null) return { ...currentTerm, isSample: null, coverage: "UNKNOWN", items: [] };

  const sections = new Map();
  for (const r of rows) {
    if (r.sectionId === null) continue;
    if (!sections.has(r.sectionId)) {
      sections.set(r.sectionId, {
        courseId: String(r.courseId), courseCode: r.code, courseName: r.name,
        sectionId: String(r.sectionId), sectionNo: r.sectionNo, times: [],
      });
    }
    if (r.day !== null) sections.get(r.sectionId).times.push({
      dayOfWeek: r.day, startTime: hhmm(r.startMinute), endTime: hhmm(r.endMinute),
    });
  }
  const complete = sections.size === expected && rows.every((r) =>
    r.sectionId === null || sections.get(r.sectionId).times.length === r.sessions);
  const coverage = !complete ? "PARTIAL" : expected === 0 ? "EMPTY" : "COMPLETE";
  return { ...currentTerm, isSample: rows.some((r) => r.sample || r.sectionSample), coverage, items: [...sections.values()] };
}
