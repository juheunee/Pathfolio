// 유사 이수 학생 과목 추천(RECO-02) API 통합 테스트(db:migrate, db:seed 적용 후 실행)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { signToken } from "../src/auth.js";
import { initPool, closePool, query } from "../src/db.js";
import { groupCourses, similarCourses } from "../src/similar-courses.js";

let server;
let baseUrl;
let enrolled; // 시드: 29과목 이수, 6과목 수강 중, 모바일·웹공학
let freshman; // 시드: 2과목 이수, 4과목 수강 중

async function api(token, path) {
  const res = await fetch(baseUrl + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: await res.json() };
}

async function login(loginId) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password: process.env.DEMO_PASSWORD }),
  });
  return (await res.json()).accessToken;
}

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  enrolled = await login("demo-enrolled");
  freshman = await login("demo-freshman");
});

after(async () => {
  server.close();
  await closePool();
});

test("로그인이 필요함", async () => {
  assert.equal((await api(null, "/me/similar-courses")).status, 401);
});

test("재학생: 비슷한 학생 10명 기준 안 듣고 계획에도 없는 과목 5개, 신원 없이 인원만", async () => {
  const { status, body } = await api(enrolled, "/me/similar-courses");
  assert.equal(status, 200);
  assert.equal(body.reason, null);
  assert.equal(body.peerCount, 10);
  assert.equal(body.isSample, true);
  assert.equal(body.items.length, 5);
  const taken = new Set(
    (await query(
      `SELECT r.course_id AS "courseId" FROM academic_records r JOIN accounts a ON a.id = r.account_id WHERE a.login_id = 'demo-enrolled'`,
    )).map((r) => String(r.courseId)),
  );
  // 대표 로드맵(웹 백엔드 준비 계획)에 담은 과목도 추천에서 빠짐
  const planned = new Set(
    (await query(
      `SELECT i.course_id AS "courseId" FROM roadmap_items i JOIN roadmaps m ON m.id = i.roadmap_id JOIN accounts a ON a.id = m.owner_id
        WHERE a.login_id = 'demo-enrolled' AND m.is_representative AND i.kind = 'COURSE'`,
    )).map((r) => String(r.courseId)),
  );
  assert.ok(body.plannedExcluded > 0);
  for (const item of body.items) {
    assert.ok(!taken.has(item.course.id), `${item.course.code} 는 이미 들은 과목`);
    assert.ok(!planned.has(item.course.id), `${item.course.code} 는 이미 계획한 과목`);
    assert.ok(item.count >= 2 && item.count <= body.peerCount);
    assert.equal(typeof item.course.id, "string");
    assert.ok(Array.isArray(item.recognitions));
    assert.deepEqual(Object.keys(item).sort(), ["count", "course", "ratio", "recognitions"]);
  }
  // 인원 많은 순
  assert.deepEqual(body.items.map((i) => i.count), [...body.items.map((i) => i.count)].sort((a, b) => b - a));
  // 내 트랙(모바일·웹공학)에서 인정되는 과목은 트랙 이름과 이수구분이 붙음
  const recognized = body.items.flatMap((i) => i.recognitions);
  assert.ok(recognized.length > 0);
  assert.ok(recognized.every((r) => r.track.name && ["MAJOR_BASIC", "MAJOR_REQUIRED", "MAJOR_ELECTIVE"].includes(r.category)));
});

test("신입생: 수강 중인 과목도 들은 과목으로 세어 추천하고, 트랙이 없으면 인정 구분은 빈 목록", async () => {
  const { status, body } = await api(freshman, "/me/similar-courses");
  assert.equal(status, 200);
  assert.equal(body.reason, null);
  assert.equal(body.myCourseCount, 6);
  assert.ok(body.items.length > 0 && body.items.every((i) => i.recognitions.length === 0));
});

test("DB가 고른 비슷한 학생으로 계산한 추천이 모든 학생을 서버에서 비교한 결과와 같음", async () => {
  const rows = await query(
    `SELECT DISTINCT r.account_id AS "accountId", r.course_id AS "courseId", a.department_id AS "departmentId"
       FROM academic_records r JOIN accounts a ON a.id = r.account_id
      WHERE a.role IN ('STUDENT', 'ALUMNI') AND a.status = 'ACTIVE'`,
  );
  const plans = groupCourses(await query(
    `SELECT m.owner_id AS "accountId", i.course_id AS "courseId" FROM roadmap_items i JOIN roadmaps m ON m.id = i.roadmap_id
      WHERE m.is_representative AND i.kind = 'COURSE'`,
  ));
  const skip = new Set((await query(`SELECT id AS "id" FROM courses WHERE liberal_category = 'LIBERAL_REQUIRED'`)).map((r) => r.id));
  const taken = groupCourses(rows);
  const departments = new Map(rows.map((r) => [r.accountId, r.departmentId]));
  assert.ok(taken.size > 50);
  await Promise.all([...taken].map(async ([id, mine]) => {
    const peers = new Map([...taken].filter(([other]) => other !== id && departments.get(other) === departments.get(id)));
    const expected = similarCourses(mine, peers, plans.get(id), skip);
    const { body } = await api(signToken(id), "/me/similar-courses");
    const actual = {
      reason: body.reason, peerCount: body.peerCount, plannedExcluded: body.plannedExcluded,
      items: body.items.map((i) => ({ courseId: Number(i.course.id), count: i.count, ratio: i.ratio })),
    };
    const { reason, peerCount, plannedExcluded, items } = expected;
    assert.deepEqual(actual, { reason, peerCount, plannedExcluded, items }, `계정 ${id}`);
  }));
});

test("이수 과목이 5개 미만이면 계산하지 않음", async () => {
  // 로그인할 수 없는 가상 1학년(2과목 이수)이라 서버가 서명한 토큰 사용
  const [sample] = await query(`SELECT id AS "id" FROM accounts WHERE login_id = 'sample-001'`);
  const { status, body } = await api(signToken(sample.id), "/me/similar-courses");
  assert.equal(status, 200);
  assert.equal(body.reason, "FEW_COURSES");
  assert.deepEqual(body.items, []);
  assert.equal(body.minMyCourses, 5);
});
