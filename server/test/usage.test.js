// 화면 이용 기록과 집계 API 통합 테스트(db:migrate, db:seed 적용 후 실행)
// 다른 기록과 섞이지 않도록 늘어난 횟수만 비교
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { closePool, initPool, query } from "../src/db.js";
import { SCREENS } from "../src/usage.js";

let server;
let baseUrl;
let admin;
let enrolled;
let alumni;

const send = (path, token, body) => fetch(baseUrl + path, {
  method: body ? "POST" : "GET",
  headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { "Content-Type": "application/json" }) },
  body: body && JSON.stringify(body),
});
const open = async (screen, token) => (await send("/usage", token, { screen })).status;
const usage = async (q = "") => (await send(`/admin/analytics/usage?${q}`, admin)).json();
const countOf = (data, id) => data.screens.find((s) => s.id === id).count;
const login = async (loginId) =>
  (await (await send("/auth/login", null, { loginId, password: process.env.DEMO_PASSWORD })).json()).accessToken;

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  [admin, enrolled, alumni] = await Promise.all(["demo-admin", "demo-enrolled", "demo-alumni"].map(login));
});

after(async () => {
  server.close();
  await closePool();
});

test("화면을 열 때마다 화면별, 오늘, 전체 횟수가 1씩 늘어남", async () => {
  const before = await usage();
  for (let i = 0; i < 3; i++) assert.equal(await open("retake", enrolled), 204);
  const result = await usage();
  assert.equal(countOf(result, "retake") - countOf(before, "retake"), 3);
  assert.equal(result.totalCount - before.totalCount, 3);
  for (const list of ["daily", "hourly", "screens"]) {
    assert.equal(result[list].reduce((n, row) => n + row.count, 0), result.totalCount, list);
  }
  assert.ok(result.daily.at(-1).count >= 3);
});

test("동시에 열어도 빠지는 횟수 없음", async () => {
  const before = countOf(await usage(), "timetable");
  const statuses = await Promise.all(Array.from({ length: 30 }, () => open("timetable", enrolled)));
  assert.ok(statuses.every((s) => s === 204), statuses.join());
  assert.equal(countOf(await usage(), "timetable") - before, 30);
});

test("학년 조건: 졸업생 이용은 졸업생에만 더해짐", async () => {
  const before = [await usage("gradeLevel=3"), await usage("gradeLevel=ALUMNI")];
  await open("mypage", alumni);
  const result = [await usage("gradeLevel=3"), await usage("gradeLevel=ALUMNI")];
  assert.deepEqual(result.map((r, i) => countOf(r, "mypage") - countOf(before[i], "mypage")), [0, 1]);
});

test("관리자가 연 화면은 세지 않음", async () => {
  const { totalCount } = await usage();
  assert.equal(await open("home", admin), 204);
  assert.equal((await usage()).totalCount, totalCount);
});

test("기간만큼의 날짜를 오래된 순서로 보내고 기록이 없는 날은 0", async () => {
  for (const days of [7, 30, 90]) {
    const { daily, hourly, screens } = await usage(`days=${days}`);
    assert.equal(daily.length, days);
    assert.deepEqual(daily.map((d) => d.date), daily.map((d) => d.date).toSorted());
    assert.equal(hourly.length, 24);
    assert.equal(screens.length, Object.keys(SCREENS).length);
  }
});

test("저장하는 칸은 날짜, 시간대, 화면, 학년, 횟수뿐", async () => {
  const columns = await query(`SELECT column_name AS "name" FROM user_tab_columns WHERE table_name = 'USAGE_COUNTS'`);
  assert.deepEqual(columns.map((c) => c.name).sort(), ["GRADE_LEVEL", "SCREEN", "USED_HOUR", "USED_ON", "USE_COUNT"]);
});

test("없는 화면, 토큰 없는 기록, 없는 기간은 거절하고 학생은 집계를 볼 수 없음", async () => {
  assert.equal(await open("secret", enrolled), 400);
  assert.equal(await open("home", null), 401);
  assert.equal((await send("/admin/analytics/usage?days=5", admin)).status, 400);
  assert.equal((await send("/admin/analytics/usage", enrolled)).status, 403);
  assert.equal((await send("/admin/analytics/usage/export?format=csv", enrolled)).status, 403);
});

test("파일에는 고른 조건과 화면 집계와 같은 숫자가 들어감", async () => {
  const q = "days=7&gradeLevel=3";
  const data = await usage(q);
  const csv = (await (await send(`/admin/analytics/usage/export?format=csv&${q}`, admin)).text()).split("\r\n");
  for (const line of ["조건,기간,,최근 7일", "조건,학년,,3학년", `요약,전체 이용 횟수,,${data.totalCount}`,
    ...data.screens.map((s) => `화면별,${s.name},,${s.count}`), ...data.daily.map((d) => `날짜별,${d.date},,${d.count}`),
    ...data.hourly.map((h) => `시간대별,${h.hour}시,,${h.count}`)]) assert.ok(csv.includes(line), line);

  const xlsx = await send(`/admin/analytics/usage/export?format=xlsx&${q}`, admin);
  assert.match(xlsx.headers.get("content-type"), /spreadsheetml\.sheet/);
  assert.equal(Buffer.from(await xlsx.arrayBuffer()).subarray(0, 2).toString(), "PK");
});
