// 관리자 권한 검사와 학사일정 조회, 등록, 수정 API 통합 테스트(db:migrate, db:seed 적용 후 실행)
// 만든 일정은 제목 앞 "테스트 " 로 구분해 끝나면 삭제
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, inTransaction } from "../src/db.js";

let server;
let baseUrl;
let admin;
let student;

async function api(token, method, path, body) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

async function login(loginId) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password: process.env.DEMO_PASSWORD }),
  });
  return (await res.json()).accessToken;
}

const event = (overrides = {}) => ({
  title: "테스트 트랙 선택 신청",
  category: "TRACK_SELECTION",
  startDate: "2030-11-04",
  endDate: "2030-11-08",
  targetGrade: 1,
  targetYear: 2030,
  targetTermCode: "2",
  ...overrides,
});

const cleanUp = () => inTransaction((conn) => conn.execute(`DELETE FROM academic_events WHERE title LIKE '테스트 %'`));

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  admin = await login("demo-admin");
  student = await login("demo-freshman");
  await cleanUp();
});

after(async () => {
  await cleanUp();
  server.close();
  await closePool();
});

test("관리자 API: 토큰 없으면 401, 학생 토큰이면 403, 관리자 토큰이면 201", async () => {
  assert.equal((await api(null, "POST", "/admin/academic-events", event())).status, 401);
  const denied = await api(student, "POST", "/admin/academic-events", event());
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, "FORBIDDEN");
  assert.equal((await api(student, "PATCH", "/admin/academic-events/1", { title: "테스트 바꿈" })).status, 403);

  const created = await api(admin, "POST", "/admin/academic-events", event());
  assert.equal(created.status, 201);
  assert.equal(typeof created.body.id, "string");
  assert.equal(created.body.startDate, "2030-11-04");
  assert.equal(created.body.isSample, false);
  assert.equal(created.body.description, null);
});

test("관리자가 등록, 수정한 일정이 학생 조회에 반영되고 기간, 학년 필터가 동작", async () => {
  const { body: created } = await api(admin, "POST", "/admin/academic-events", event({ title: "테스트 1학년 일정", startDate: "2031-11-04", endDate: "2031-11-08", targetYear: 2031 }));
  const { body: all } = await api(admin, "POST", "/admin/academic-events",
    event({ title: "테스트 전 학년 일정", targetGrade: null, startDate: "2031-12-01", endDate: "2031-12-03", targetYear: 2031 }));

  const list = async (qs) => (await api(student, "GET", `/academic-events?${qs}`)).body.items.map((e) => e.title);
  assert.deepEqual(await list("from=2031-11-01&to=2031-12-31"), ["테스트 1학년 일정", "테스트 전 학년 일정"]);
  // 학년 필터: 2학년이면 전 학년 대상만
  assert.deepEqual(await list("from=2031-11-01&to=2031-12-31&grade=2"), ["테스트 전 학년 일정"]);
  // 기간이 걸치기만 해도 포함(11/8 끝나는 일정을 11/8부터 조회)
  assert.deepEqual(await list("from=2031-11-08&to=2031-11-30"), ["테스트 1학년 일정"]);

  const patched = await api(admin, "PATCH", `/admin/academic-events/${created.id}`, { endDate: "2031-11-20", description: "트랙 선택 안내" });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.endDate, "2031-11-20");
  assert.equal(patched.body.title, "테스트 1학년 일정");
  assert.deepEqual(await list("from=2031-11-15&to=2031-11-30"), ["테스트 1학년 일정"]);

  // 대상 학기를 비우면 학기와 관계없는 일정
  const cleared = await api(admin, "PATCH", `/admin/academic-events/${all.id}`, { targetYear: null, targetTermCode: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.targetTermCode, null);
});

test("종료일이 시작일보다 앞서거나 대상 학기 연도와 구분 중 하나만 보내면 400", async () => {
  const backwards = await api(admin, "POST", "/admin/academic-events", event({ startDate: "2030-11-10", endDate: "2030-11-09" }));
  assert.equal(backwards.status, 400);
  assert.equal(backwards.body.error.details[0].field, "endDate");
  assert.equal((await api(admin, "POST", "/admin/academic-events", event({ targetTermCode: null }))).status, 400);
  assert.equal((await api(admin, "POST", "/admin/academic-events", event({ startDate: "2030-02-30" }))).status, 400);

  // 수정은 기존 값과 합쳐 검사(시작일 11/4 인 일정의 종료일만 앞당김)
  const { body: created } = await api(admin, "POST", "/admin/academic-events", event({ title: "테스트 수정 검사" }));
  assert.equal((await api(admin, "PATCH", `/admin/academic-events/${created.id}`, { endDate: "2030-11-01" })).status, 400);
  assert.equal((await api(admin, "PATCH", `/admin/academic-events/${created.id}`, { targetYear: null })).status, 400);
  assert.equal((await api(admin, "PATCH", `/admin/academic-events/${created.id}`, {})).status, 400);
  assert.equal((await api(student, "GET", "/academic-events?from=2030-12-01&to=2030-11-01")).status, 400);
});

test("없는 일정 수정은 404, 학사일정 조회는 로그인 필요", async () => {
  assert.equal((await api(admin, "PATCH", "/admin/academic-events/999999", { title: "테스트 없음" })).status, 404);
  assert.equal((await api(null, "GET", "/academic-events")).status, 401);
  const seeded = await api(student, "GET", "/academic-events?from=2027-01-01&to=2027-12-31");
  assert.ok(seeded.body.items.length >= 5);
  assert.ok(seeded.body.items.every((e) => typeof e.isSample === "boolean"));
});

test("시드의 수강신청, 트랙변경 신청 날짜는 학업이수가이드 달력과 같고 출처가 있음", async () => {
  const { body } = await api(student, "GET", "/academic-events?from=2026-11-01&to=2027-02-28");
  const find = (title) => body.items.find((e) => e.title === title);
  const registration = find("2027-1학기 수강신청");
  assert.deepEqual([registration.startDate, registration.endDate], ["2027-02-16", "2027-02-18"]);
  assert.deepEqual([registration.targetYear, registration.targetTermCode], [2027, "1"]);
  const change = find("트랙변경 신청");
  assert.deepEqual([change.startDate, change.endDate], ["2027-01-18", "2027-01-22"]);
  for (const e of [registration, change]) {
    assert.equal(e.isSample, false);
    assert.ok(e.sourceNote);
  }
});

test("관리자가 삭제한 일정은 조회에서 빠지고, 학생 삭제는 403, 없는 일정 삭제는 404", async () => {
  const { body: created } = await api(admin, "POST", "/admin/academic-events",
    event({ title: "테스트 삭제 대상", startDate: "2032-03-02", endDate: "2032-03-06", targetYear: 2032 }));
  assert.equal((await api(student, "DELETE", `/admin/academic-events/${created.id}`)).status, 403);
  assert.equal((await api(admin, "DELETE", `/admin/academic-events/${created.id}`)).status, 204);
  const { body } = await api(student, "GET", "/academic-events?from=2032-01-01&to=2032-12-31");
  assert.deepEqual(body.items, []);
  assert.equal((await api(admin, "DELETE", `/admin/academic-events/${created.id}`)).status, 404);
});
