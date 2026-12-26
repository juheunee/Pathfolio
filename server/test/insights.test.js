// 인기 희망 직무(SHARE-04), 선배 마일스톤 추천(ROAD-04) API 통합 테스트(db:migrate, db:seed 적용 후 실행). 저장하는 데이터 없음
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool } from "../src/db.js";

let server;
let baseUrl;
let student;
let jobs;
let tracks;

async function get(path, token = student) {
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
  student = await login("demo-enrolled");
  jobs = Object.fromEntries((await get("/jobs")).body.items.map((j) => [j.name, j.id]));
  tracks = Object.fromEntries((await get("/tracks")).body.items.map((t) => [t.code, t.id]));
});

after(async () => {
  server?.close();
  await closePool();
});

// 많은 순 정렬, 상위 3개, 비율 = 수/표본
function assertRanked(body) {
  assert.ok(body.items.length <= 3);
  for (const [i, item] of body.items.entries()) {
    assert.ok(item.count > 0 && item.count <= body.sampleSize);
    assert.equal(item.ratio, Math.round((item.count / body.sampleSize) * 100));
    if (i > 0) assert.ok(body.items[i - 1].count >= item.count);
  }
}

test("로그인이 필요하고 잘못된 트랙·직무 ID는 400, 없는 직무는 404", async () => {
  assert.equal((await get("/explore/popular-jobs", null)).status, 401);
  assert.equal((await get("/explore/milestone-suggestions?jobId=1", null)).status, 401);
  assert.equal((await get("/explore/popular-jobs?trackId=abc")).status, 400);
  assert.equal((await get(`/explore/popular-jobs?otherTrackId=${tracks.WEB}`)).status, 400);
  assert.equal((await get(`/explore/popular-jobs?trackId=${tracks.WEB}&otherTrackId=${tracks.WEB}`)).status, 400);
  assert.equal((await get("/explore/milestone-suggestions")).status, 400);
  assert.equal((await get("/explore/milestone-suggestions?jobId=999999")).status, 404);
});

test("인기 직무: 전체, 트랙, 조합 순으로 표본이 같거나 작아지고 순위·비율이 맞음", async () => {
  const all = (await get("/explore/popular-jobs")).body;
  assert.equal(all.isHidden, false);
  assert.equal(all.isSample, true);
  assertRanked(all);

  const web = (await get(`/explore/popular-jobs?trackId=${tracks.WEB}`)).body;
  assert.ok(web.sampleSize <= all.sampleSize);
  if (!web.isHidden) assertRanked(web);

  const combo = (await get(`/explore/popular-jobs?trackId=${tracks.MOBILE}&otherTrackId=${tracks.WEB}`)).body;
  const reversed = (await get(`/explore/popular-jobs?trackId=${tracks.WEB}&otherTrackId=${tracks.MOBILE}`)).body;
  assert.deepEqual(combo, reversed); // 1·2트랙 순서와 관계없이 같은 조합
  assert.ok(combo.sampleSize <= web.sampleSize);
  if (combo.isHidden) assert.deepEqual(combo.items, []);
});

test("선배 마일스톤: 숫자는 졸업생 수를 넘지 않고, 표본이 적으면 목록 없이 자료 부족", async () => {
  for (const name of Object.keys(jobs)) {
    const { status, body } = await get(`/explore/milestone-suggestions?jobId=${jobs[name]}`);
    assert.equal(status, 200, name);
    assert.equal(body.job.name, name);
    if (body.isHidden) {
      assert.ok(body.alumniCount < body.minSample, name);
      assert.deepEqual(body.items, []);
      continue;
    }
    assert.ok(body.items.length > 0 && body.items.length <= 5, name);
    for (const m of body.items) {
      assert.ok(m.count <= body.alumniCount && m.yearAfterGraduation >= 1 && m.yearAfterGraduation <= 5, `${name} ${m.title}`);
      assert.equal(m.ratio, Math.round((m.count / body.alumniCount) * 100));
    }
  }
});

test("응답에 로그인 ID, 이름, 로드맵 ID 같은 개인 정보 칸이 없음", async () => {
  const jobsBody = (await get("/explore/popular-jobs")).body;
  assert.deepEqual(Object.keys(jobsBody).sort(), ["isHidden", "isSample", "items", "minSample", "notice", "sampleSize"]);
  const ms = (await get(`/explore/milestone-suggestions?jobId=${jobs["웹 백엔드 개발자"]}`)).body;
  assert.deepEqual(Object.keys(ms).sort(), ["alumniCount", "isHidden", "isSample", "items", "job", "minSample", "notice"]);
  const text = JSON.stringify([jobsBody, ms]);
  assert.ok(!/sample-\d|alumni-\d|demo-/.test(text));
});
