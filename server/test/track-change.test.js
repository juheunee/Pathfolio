// 트랙 변경 시뮬레이션(EXPL-04) API 통합 테스트(db:migrate, db:seed 적용 후 실행). 원장과 실제 트랙은 바꾸지 않음
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, query } from "../src/db.js";

let server;
let baseUrl;
let enrolled; // 24학번 3학년 2학기(6학기차), 모바일 + 웹공학
let freshman;
let alumni;
const track = {};
const created = [];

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

const simulate = (token, body) => api(token, "POST", "/me/track-change-simulation", body);

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  enrolled = await login("demo-enrolled");
  freshman = await login("demo-freshman");
  alumni = await login("demo-alumni");
  for (const r of await query(`SELECT code AS "code", id AS "id" FROM tracks`)) track[r.code] = String(r.id);
});

after(async () => {
  for (const id of created) await api(enrolled, "DELETE", `/roadmaps/${id}`);
  server.close();
  await closePool();
});

test("로그인이 필요함", async () => {
  assert.equal((await simulate(null, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.BIGDATA })).status, 401);
});

test("2트랙 웹공학 → 빅데이터: 웹공학으로 인정된 학점이 일반선택으로, 총 학점은 그대로", async () => {
  const before = await api(enrolled, "GET", "/me");
  const { status, body } = await simulate(enrolled, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.BIGDATA });
  assert.equal(status, 200);
  assert.equal(body.currentTermOrdinal, 6);
  assert.equal(body.remainingTerms, 2);
  assert.deepEqual(body.currentTracks.map((t) => t.trackId), [track.MOBILE, track.WEB]);
  assert.deepEqual(body.newTracks.map((t) => t.trackId), [track.MOBILE, track.BIGDATA]);
  assert.equal(body.roadmapId, null);

  assert.ok(body.convertedCredits > 0);
  assert.ok(body.convertedToGeneralElective.every((c) => c.fromTrackId === track.WEB));
  assert.equal(body.convertedCredits, body.convertedToGeneralElective.reduce((s, c) => s + c.credits, 0));
  assert.equal(body.majorCredits.before.actual - body.majorCredits.after.actual, body.convertedCredits);
  assert.equal(body.generalElective.after.actual - body.generalElective.before.actual, body.convertedCredits);

  const [mobile, bigdata] = body.newTrackStatus;
  assert.equal(mobile.isNew, false);
  assert.equal(bigdata.isNew, true);
  assert.equal(bigdata.required, 39);
  assert.equal(bigdata.shortBy, 39 - bigdata.withPlan);
  assert.ok(body.missingCourses.every((c) => typeof c.isIppOnly === "boolean"));
  assert.match(body.notice, /학교 공식 판정 아님/);

  // 원장과 실제 트랙은 그대로
  const afterMe = await api(enrolled, "GET", "/me");
  assert.deepEqual(afterMe.body, before.body);
});

test("로드맵을 고르면 그 로드맵의 카드를 계획으로 함께 계산", async () => {
  const made = await api(enrolled, "POST", "/roadmaps", { title: "트랙 변경 테스트", primaryTrackId: track.MOBILE, secondaryTrackId: track.BIGDATA });
  assert.equal(made.status, 201);
  created.push(made.body.id);
  const { status, body } = await simulate(enrolled, {
    newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.BIGDATA, roadmapId: made.body.id,
  });
  assert.equal(status, 200);
  assert.equal(body.roadmapId, made.body.id);
});

test("3~7학기 재학생이 아니면 422", async () => {
  const f = await simulate(freshman, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.BIGDATA });
  assert.equal(f.status, 422);
  assert.equal(f.body.error.code, "TRACK_CHANGE_NOT_ALLOWED");
  const a = await simulate(alumni, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.BIGDATA });
  assert.equal(a.status, 422);
});

test("지금과 같은 조합(순서만 바꿔도)은 422, 없는 트랙·남의 로드맵은 404, 형식 오류는 400", async () => {
  const same = await simulate(enrolled, { newPrimaryTrackId: track.WEB, newSecondaryTrackId: track.MOBILE });
  assert.equal(same.status, 422);
  assert.equal(same.body.error.code, "SAME_TRACKS");
  assert.equal((await simulate(enrolled, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: "999999999" })).status, 404);
  assert.equal(
    (await simulate(enrolled, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.BIGDATA, roadmapId: "999999999" })).status,
    404,
  );
  assert.equal((await simulate(enrolled, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.MOBILE })).status, 400);
  assert.equal((await simulate(enrolled, { newPrimaryTrackId: track.MOBILE })).status, 400);
  assert.equal((await simulate(enrolled, { newPrimaryTrackId: track.MOBILE, newSecondaryTrackId: track.BIGDATA, extra: 1 })).status, 400);
});
