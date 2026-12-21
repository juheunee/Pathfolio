// 재수강 시뮬레이션(RESULT-03) API 통합 테스트(db:migrate, db:seed 적용 후 실행). 원장은 바꾸지 않음
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, query } from "../src/db.js";

let server;
let baseUrl;
let enrolled; // 시드: 알고리즘(V020010) C+
let freshman; // 시드: C+ 이하 과목 없음
const course = {};

async function api(token, method, path, body) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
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
  for (const r of await query(`SELECT code AS "code", id AS "id" FROM courses`)) course[r.code] = String(r.id);
});

after(async () => {
  server.close();
  await closePool();
});

test("로그인이 필요함", async () => {
  assert.equal((await api(null, "GET", "/me/retake-options")).status, 401);
  assert.equal((await api(null, "POST", "/me/retake-simulation", { retakes: [] })).status, 401);
});

test("재수강 대상: C+ 이하 과목, 지금 평점, 한도", async () => {
  const { status, body } = await api(enrolled, "GET", "/me/retake-options");
  assert.equal(status, 200);
  const algo = body.items.find((i) => i.code === "V020010");
  assert.equal(algo.gradeLetter, "C+");
  assert.equal(algo.courseId, course.V020010);
  assert.equal(algo.countsTowardLimit, true);
  assert.ok(body.items.every((i) => ["C+", "C0", "D+", "D0", "F"].includes(i.gradeLetter)));
  assert.equal(typeof body.current.gpa, "number");
  assert.deepEqual(body.retakeLimit, { total: 12, perTerm: 3, used: 0, remaining: 12 });
  assert.equal(body.maxGrade, "A0");
  assert.match(body.notice, /학교 공식 판정 아님/);

  const none = await api(freshman, "GET", "/me/retake-options");
  assert.deepEqual(none.body.items, []);
});

test("알고리즘 C+ → A0 예상: 평점은 오르고 취득학점은 그대로", async () => {
  const options = await api(enrolled, "GET", "/me/retake-options");
  const { status, body } = await api(enrolled, "POST", "/me/retake-simulation", {
    retakes: [{ courseId: course.V020010, expectedGrade: "A0" }],
  });
  assert.equal(status, 200);
  assert.deepEqual(body.before, options.body.current);
  assert.ok(body.after.gpa > body.before.gpa);
  assert.equal(body.gpaChange, Math.round((body.after.gpa - body.before.gpa) * 100) / 100);
  assert.equal(body.after.earnedCredits, body.before.earnedCredits);
  assert.equal(body.items[0].earnedCreditsChange, 0);
  assert.deepEqual(body.warnings, []);

  // 시뮬레이션은 원장을 바꾸지 않음
  assert.deepEqual((await api(enrolled, "GET", "/me/retake-options")).body, options.body);
});

test("C+ 이하가 아닌 과목은 422, A+·빈 목록·중복·형식 오류는 400", async () => {
  const notAllowed = await api(enrolled, "POST", "/me/retake-simulation", {
    retakes: [{ courseId: course.CTE0001, expectedGrade: "A0" }],
  });
  assert.equal(notAllowed.status, 422);
  assert.equal(notAllowed.body.error.code, "RETAKE_NOT_ALLOWED");
  assert.deepEqual(notAllowed.body.error.details.courseIds, [course.CTE0001]);

  const bad = async (body) => (await api(enrolled, "POST", "/me/retake-simulation", body)).status;
  assert.equal(await bad({ retakes: [{ courseId: course.V020010, expectedGrade: "A+" }] }), 400);
  assert.equal(await bad({ retakes: [] }), 400);
  assert.equal(await bad({ retakes: [{ courseId: course.V020010, expectedGrade: "A0" }, { courseId: course.V020010, expectedGrade: "B0" }] }), 400);
  assert.equal(await bad({}), 400);
});
