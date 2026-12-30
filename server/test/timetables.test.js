// 격리된 시드 DB용. 기존 수락 쌍을 변경하지 않고 이 테스트가 만든 관계와 시간표만 정리한다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { signToken } from "../src/auth.js";
import { initPool, closePool, query, inTransaction } from "../src/db.js";
import { newIdBind } from "../src/roadmap-store.js";

let server, a, b, c, alumni, admin;
const relationships = [];
const schedules = [];
const term = { academicYear: 2026, termCode: "2" };

async function api(user, path, status = 200, method = "GET", body) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
    method,
    headers: { ...(user && { Authorization: "Bearer " + user.token }), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  assert.equal(res.status, status, `${method} ${path} ${data?.error?.code ?? ""}`);
  return data;
}

async function login(loginId) {
  const result = await api(null, "/auth/login", 200, "POST", { loginId, password: process.env.DEMO_PASSWORD });
  return { id: Number(result.account.id), token: result.accessToken };
}

// 로그인할 수 없는 가상 학생의 테스트에서만 서버가 서명한 토큰 사용
async function sample(loginId) {
  const [row] = await query(`SELECT id AS "id" FROM accounts WHERE login_id = :loginId AND is_sample = TRUE`, { loginId });
  return { id: row.id, token: signToken(row.id) };
}

before(async () => {
  await initPool();
  server = app.listen(0);
  a = await login("demo-enrolled");
  b = await sample("sample-001");
  c = await login("demo-freshman");
  alumni = await login("demo-alumni");
  admin = await login("demo-admin");
});

after(async () => {
  server?.close();
  try {
    await inTransaction(async (conn) => {
      for (const id of relationships) await conn.execute("DELETE FROM friendships WHERE id = :id", { id });
      for (const id of schedules) await conn.execute("DELETE FROM timetables WHERE id = :id", { id });
    });
  } finally {
    await closePool();
  }
});

const own = "/me/timetable";
const friend = (id) => `/friends/${id}/timetable`;
const settings = (id) => friend(id) + "-sharing";
const share = (user, id, enabled, status = 200) => api(user, settings(id), status, "PATCH", { enabled });
const flags = (out, incoming) => ({
  sharingWithFriend: out, sharedByFriend: incoming, canView: incoming, canCompare: out && incoming,
});

test("재학생 시연 관계는 수락 1쌍과 양방향 대기 요청을 구분하고 공유 설정에 맞게 조회된다", async () => {
  const incoming = await sample("sample-013");
  const outgoing = await sample("sample-019");
  const pairs = await query(
    `SELECT id AS "id", requester_id AS "sender", addressee_id AS "receiver", status AS "status",
            requester_timetable_term AS "sent", addressee_timetable_term AS "received",
            requester_timetable_at AS "sentAt", addressee_timetable_at AS "receivedAt"
       FROM friendships WHERE (requester_id = :me AND addressee_id IN (:freshman, :outgoing))
          OR (requester_id = :incoming AND addressee_id = :me)`,
    { me: a.id, freshman: c.id, outgoing: outgoing.id, incoming: incoming.id });
  assert.equal(pairs.length, 3);
  for (const [view, peer] of [["received", incoming], ["sent", outgoing]]) {
    const row = pairs.find(r => r.sender === peer.id || r.receiver === peer.id);
    assert.equal(row.status, "PENDING");
    assert.deepEqual([row.sent, row.received, row.sentAt, row.receivedAt], [null, null, null, null]);
    const { items } = await api(a, "/me/friends?view=" + view);
    const request = items.find(i => i.id === String(row.id));
    assert.equal(request.user.id, String(peer.id));
    assert.equal(request.canAccept, view === "received");
    assert.equal(request.canCancel, view === "sent");
    assert.ok(!("timetableSharing" in request));
    await api(a, friend(row.id), 404);
  }

  // 기존 비공개 DB에서 전체 시드를 다시 실행해도 철회한 방향은 꺼져 있다.
  const pair = pairs.find(r => r.receiver === c.id);
  assert.equal(pair.status, "ACCEPTED");
  for (const [viewer, sent, received, time, count] of [
    [a, pair.sent, pair.received, pair.sentAt, 4],
    [c, pair.received, pair.sent, pair.receivedAt, 6],
  ]) {
    assert.ok(sent === null || (sent === "2026-2" && time));
    const access = await api(viewer, settings(pair.id));
    assert.deepEqual(access, { friendshipId: String(pair.id), ...term, ...flags(!!sent, !!received) });
    const table = await api(viewer, friend(pair.id), received ? 200 : 404);
    if (received) {
      assert.equal(table.coverage, "COMPLETE");
      assert.equal(table.items.length, count);
    }
  }
});

test("시연 3명의 실제 저장 시간·기존 과목·분반·학기·요일과 비중첩을 확인한다", async () => {
  const [mine, other, freshman] = await Promise.all([a, b, c].map((u) => api(u, own)));
  for (const [user, table, count] of [[a, mine, 6], [b, other, 4], [c, freshman, 4]]) {
    assert.equal(table.academicYear, 2026);
    assert.equal(table.termCode, "2");
    assert.equal(table.isSample, true);
    assert.equal(table.coverage, "COMPLETE");
    assert.equal(table.items.length, count);
    const stored = await query(
      `SELECT s.id AS "id", c.code AS "code", st.day_of_week AS "day", st.start_minute AS "startMinute",
              st.end_minute AS "endMinute" FROM timetables t JOIN timetable_enrollments e ON e.timetable_id=t.id
         JOIN course_sections s ON e.section_id=s.id JOIN courses c ON c.id=s.course_id
         JOIN section_times st ON st.section_id=s.id WHERE t.account_id=:ownerId
         AND t.academic_year=2026 AND t.term_code='2' ORDER BY c.code, st.day_of_week, st.start_minute`,
      { ownerId: user.id },
    );
    const minutes = (time) => {
      assert.match(time, /^([01]\d|2[0-3]):[0-5]\d$/);
      return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    };
    const slots = table.items.flatMap((i) => i.times.map((t) => ({
      id: Number(i.sectionId), code: i.courseCode, day: t.dayOfWeek,
      startMinute: minutes(t.startTime), endMinute: minutes(t.endTime),
    })));
    assert.deepEqual(slots, stored);
    assert.ok(table.items.some((i) => new Set(i.times.map((t) => t.dayOfWeek)).size >= 2));
    for (const [index, slot] of slots.entries()) {
      assert.ok(slot.day >= 1 && slot.day <= 7 && slot.startMinute < slot.endMinute);
      assert.ok(!slots.slice(0, index).some((s) => s.day === slot.day &&
        s.startMinute < slot.endMinute && slot.startMinute < s.endMinute));
    }
  }
  const shared = (x, y, same) => x.items.some((i) =>
    y.items.some((j) => i.courseId === j.courseId && (i.sectionId === j.sectionId) === same));
  assert.ok(shared(mine, freshman, true) && shared(mine, freshman, false));
  assert.deepEqual(await api(a, own + "?academicYear=2026&termCode=2"), mine);
});

test("시연 재학생, 신입생의 2026-2 수강 중 기록과 시간표, 재학생 대표 로드맵 3학년 2학기가 같은 과목", async () => {
  const courseIds = (rows) => rows.map((r) => String(r.courseId)).sort();
  for (const user of [a, c]) {
    const records = (await api(user, "/me/academic-records")).items.filter((r) => r.takenYear === 2026 && r.termCode === "2");
    assert.ok(records.length > 0 && records.every((r) => r.gradeLetter === null));
    assert.deepEqual(courseIds((await api(user, own)).items), records.map((r) => r.course.id).sort());
  }
  const cards = await query(
    `SELECT i.course_id AS "courseId" FROM roadmap_items i JOIN roadmap_terms t ON t.id = i.term_id JOIN roadmaps m ON m.id = i.roadmap_id
      WHERE m.owner_id = :ownerId AND m.is_representative AND t.plan_year = 3 AND t.term_code = '2' AND i.kind = 'COURSE'`,
    { ownerId: a.id },
  );
  assert.deepEqual(courseIds(cards), courseIds((await api(a, own)).items));
});

test("인증·역할·학기 입력을 검사하고 미보유, 명시적 빈 학기, 시간 누락을 구분한다", async () => {
  await api(null, own, 401);
  await api(admin, own, 403);
  for (const q of ["academicYear=2025&termCode=2", "academicYear=2027&termCode=1", "termCode=2",
    "academicYear=2026&termCode=3", "accountId=1"]) await api(a, own + "?" + q, 400);
  assert.deepEqual(await api(alumni, own), { ...term, coverage: "UNKNOWN", isSample: null, items: [] });
  const empty = await sample("sample-002");
  const partial = await sample("sample-003");
  for (const user of [empty, partial]) {
    const id = await inTransaction(async (conn) => {
      const { outBinds } = await conn.execute(
        `INSERT INTO timetables (account_id,academic_year,term_code,expected_courses,is_sample,source_note)
         VALUES (:ownerId,2026,'2',:n,TRUE,'EXTRA-03 test') RETURNING id INTO :newId`,
        { ownerId: user.id, n: user === empty ? 0 : 1, newId: newIdBind() });
      return outBinds.newId[0];
    });
    schedules.push(id);
  }
  assert.equal((await api(empty, own)).coverage, "EMPTY");
  assert.equal((await api(partial, own)).coverage, "PARTIAL");
});

test("시간 범위, 요일, 중복 등록은 DB가 차단하고 복수 회차 중 하나가 없으면 PARTIAL", async () => {
  const owner = await sample("sample-004");
  const id = await inTransaction(async (conn) => {
    const { outBinds } = await conn.execute(
      `INSERT INTO timetables (account_id,academic_year,term_code,expected_courses,is_sample,source_note)
       VALUES (:ownerId,2026,'2',1,TRUE,'EXTRA-03 test') RETURNING id INTO :newId`,
      { ownerId: owner.id, newId: newIdBind() });
    return outBinds.newId[0];
  });
  schedules.push(id);
  const { section, course } = await inTransaction(async (conn) => {
    const [row] = (await conn.execute("SELECT id AS \"course\" FROM courses WHERE code='GEN0736'")).rows;
    const { outBinds } = await conn.execute(
      `INSERT INTO course_sections (course_id,academic_year,term_code,section_no,expected_sessions,is_sample,source_note)
       VALUES (:course,2026,'2',:num,2,TRUE,'EXTRA-03 test') RETURNING id INTO :newId`,
      { course: row.course, num: "TEST-" + id, newId: newIdBind() });
    return { section: outBinds.newId[0], course: row.course };
  });
  try {
    const enroll = () => inTransaction((conn) => conn.execute(
      `INSERT INTO timetable_enrollments (timetable_id,course_id,section_id,academic_year,term_code)
       VALUES (:id,:course,:section,2026,'2')`, { id, course, section }));
    await enroll();
    await assert.rejects(enroll(), { errorNum: 1 });
    const insert = (day, start, end) => inTransaction((conn) => conn.execute(
      "INSERT INTO section_times (section_id,day_of_week,start_minute,end_minute) VALUES (:1,:2,:3,:4)",
      [section, day, start, end]));
    for (const args of [[0,540,615], [8,540,615], [1,-1,615], [1,600,600], [1,610,600], [1,610,1440]]) {
      await assert.rejects(insert(...args), { errorNum: 2290 });
    }
    await insert(1, 540, 615);
    const result = await api(owner, own);
    assert.equal(result.coverage, "PARTIAL");
    assert.equal(result.items[0].times.length, 1);
  } finally {
    await inTransaction(async (conn) => {
      await conn.execute("DELETE FROM timetables WHERE id=:id", { id });
      await conn.execute("DELETE FROM course_sections WHERE id=:id", { id: section });
    });
  }
});

test("수락과 별개로 방향별 허용·철회·삭제·재등록 및 FRIENDS 권한을 검사한다", async (t) => {
  // 시드 관계와 friends.test.js가 사용하는 쌍을 피한다.
  const sender = c;
  const receiver = b;
  const outsider = a;
  const pair = await query(
    `SELECT id FROM friendships WHERE (requester_id=:x AND addressee_id=:y)
       OR (requester_id=:y AND addressee_id=:x)`, { x: sender.id, y: receiver.id });
  assert.equal(pair.length, 0);
  const tracks = await query('SELECT id AS "id" FROM tracks ORDER BY id FETCH FIRST 2 ROWS ONLY');
  const map = await api(receiver, "/roadmaps", 201, "POST", {
    title: "시간표 권한 검증", primaryTrackId: tracks[0].id, secondaryTrackId: tracks[1].id,
  });
  t.after(async () => {
    await inTransaction((conn) => conn.execute("DELETE FROM roadmaps WHERE id=:id AND owner_id=:who",
      { id: map.id, who: receiver.id }));
  });
  const detail = "/shared/roadmaps/" + map.id;
  const { inviteCode } = await api(receiver, "/me/friend-invites", 201, "POST");
  async function request() {
    const { id } = await api(sender, "/friend-requests", 201, "POST", { inviteCode });
    relationships.push(id);
    return id;
  }
  const decide = (id, status) => api(receiver, "/friend-requests/" + id, 200, "PATCH", { status });
  const rejected = await request();
  await decide(rejected, "REJECTED");
  await share(sender, rejected, true, 404);
  await api(sender, friend(rejected), 404);
  const id = await request();
  await share(sender, id, true, 404);
  await api(receiver, friend(id), 404);
  await api(sender, settings(id), 404);
  const sent = await api(sender, "/me/friends?view=sent");
  assert.ok(!("timetableSharing" in sent.items.find((item) => item.id === id)));
  await decide(id, "ACCEPTED");
  const expected = (out, incoming) => ({ friendshipId: id, ...term, ...flags(out, incoming) });
  assert.deepEqual(await api(sender, settings(id)), expected(false, false));
  await api(sender, friend(id), 404);
  await api(receiver, friend(id), 404);
  await api(sender, detail);
  await api(null, friend(id), 401);
  await api(admin, settings(id), 403);
  await api(outsider, settings(id), 404);
  await share(outsider, id, true, 404);
  await api(sender, friend("9999999999"), 404);
  await api(sender, settings(id), 400, "PATCH", { enabled: true, ownerId: receiver.id });
  await share(sender, id, "true", 400);
  assert.deepEqual(await share(sender, id, true), expected(true, false));
  assert.deepEqual(await api(receiver, settings(id)), expected(false, true));
  await api(sender, friend(id), 404);
  const result = await api(receiver, friend(id));
  assert.deepEqual(result, await api(sender, own));
  assert.deepEqual(Object.keys(result).sort(), ["academicYear", "coverage", "isSample", "items", "termCode"]);
  for (const item of result.items) {
    assert.deepEqual(Object.keys(item).sort(), ["courseCode", "courseId", "courseName", "sectionId", "sectionNo", "times"]);
    for (const time of item.times) assert.deepEqual(Object.keys(time).sort(), ["dayOfWeek", "endTime", "startTime"]);
  }
  await api(receiver, friend(id) + "?academicYear=2025&termCode=2", 400);
  await api(receiver, settings(id) + "?academicYear=2027&termCode=1", 400, "PATCH", { enabled: true });
  assert.deepEqual(await share(receiver, id, true), expected(true, true));
  assert.deepEqual(await api(sender, friend(id)), await api(receiver, own));
  await api(outsider, friend(id), 404);
  for (const user of [sender, receiver]) {
    const page = await api(user, "/me/friends");
    assert.deepEqual(page.items.find((item) => item.id === id).timetableSharing, flags(true, true));
  }
  assert.deepEqual(await share(sender, id, false), expected(false, true));
  await api(receiver, friend(id), 404);
  await api(sender, friend(id));
  await api(sender, detail);
  const [state] = await query(
    `SELECT requester_timetable_term AS "outgoing", addressee_timetable_term AS "incoming",
     requester_timetable_at AS "changed", addressee_timetable_at AS "other" FROM friendships WHERE id=:id`, { id });
  assert.ok(state.changed && state.other);
  assert.equal(state.outgoing, null);
  assert.equal(state.incoming, "2026-2");
  await share(sender, id, true);
  await api(receiver, "/friends/" + id, 204, "DELETE");
  await api(sender, friend(id), 404);
  await api(receiver, friend(id), 404);
  await share(receiver, id, true, 404);
  await api(sender, detail, 404);
  const again = await request();
  assert.notEqual(again, id);
  await decide(again, "ACCEPTED");
  assert.deepEqual(await api(sender, settings(again)), { ...expected(false, false), friendshipId: again });
  await api(receiver, friend(again), 404);
  await api(sender, friend(again), 404);
});
