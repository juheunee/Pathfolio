// 인기 희망 직무(SHARE-04), 선배 마일스톤 추천(ROAD-04) API 통합 테스트(db:migrate, db:seed 적용 후 실행). 저장하는 데이터 없음
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, inTransaction, query } from "../src/db.js";
import { signToken } from "../src/auth.js";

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
      // 자료 부족이면 졸업생 수도 보내지 않음
      assert.equal("alumniCount" in body, false, name);
      assert.deepEqual(body.items, []);
      continue;
    }
    // 졸업생 수는 활성 계정의 전체·익명 공개 대표 로드맵 수와 같음(비활성 계정, 친구 공개 제외)
    const [{ n }] = await query(
      `SELECT COUNT(*) AS "n" FROM roadmaps r JOIN accounts a ON a.id = r.owner_id
        WHERE a.role = 'ALUMNI' AND a.status = 'ACTIVE' AND r.is_representative AND r.visibility IN ('PUBLIC', 'ANONYMOUS') AND r.job_id = :jobId`,
      { jobId: jobs[name] },
    );
    assert.equal(body.alumniCount, n, name);
    assert.ok(body.items.length > 0 && body.items.length <= 5, name);
    for (const m of body.items) {
      assert.ok(m.count >= 2, `${name} ${m.title}: 한 명만 넣은 목표는 제외`);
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

test("인기 직무: 자료 부족이면 표본 수 없이 기준만", async () => {
  // 공개한 로드맵이 5개 미만인 조합을 하나 찾아 확인(가상 데이터는 대부분 조합이 5개 미만)
  const ids = Object.values(tracks);
  for (const a of ids) {
    for (const b of ids) {
      if (a >= b) continue;
      const body = (await get(`/explore/popular-jobs?trackId=${a}&otherTrackId=${b}`)).body;
      if (!body.isHidden) continue;
      assert.deepEqual(Object.keys(body).sort(), ["isHidden", "isSample", "items", "minSample", "notice"]);
      return;
    }
  }
  assert.fail("자료 부족 조합이 없음");
});

test("선배 마일스톤: 친구 공개 로드맵의 목표는 친구 관계와 상관없이 집계하지 않음, 작성자 기준으로 한 번만 셈", async () => {
  const TITLE = "통합테스트 공개범위 확인용 목표";
  // 졸업생 공개(전체·익명) 대표 로드맵이 3개 이상이고 친구 공개 졸업생 대표 로드맵도 있는 직무
  const [target] = await query(
    `SELECT r.job_id AS "jobId" FROM roadmaps r JOIN accounts a ON a.id = r.owner_id
      WHERE a.role = 'ALUMNI' AND r.is_representative AND r.job_id IS NOT NULL
      GROUP BY r.job_id
     HAVING COUNT(CASE WHEN r.visibility IN ('PUBLIC', 'ANONYMOUS') THEN 1 END) >= 3 AND COUNT(CASE WHEN r.visibility = 'FRIENDS' THEN 1 END) >= 1
      ORDER BY r.job_id FETCH FIRST 1 ROWS ONLY`,
  );
  assert.ok(target, "조건에 맞는 직무가 없음. db:seed 필요");
  const pick = (visibility) => query(
    `SELECT r.id AS "roadmapId", r.owner_id AS "ownerId" FROM roadmaps r JOIN accounts a ON a.id = r.owner_id
      WHERE a.role = 'ALUMNI' AND r.is_representative AND r.job_id = :jobId AND r.visibility IN (${visibility})
      ORDER BY r.id`,
    { jobId: target.jobId },
  );
  const [publicA, publicB] = await pick("'PUBLIC', 'ANONYMOUS'");
  const [friendsOnly] = await pick("'FRIENDS'");
  // 친구 관계가 없는 가상 재학생 한 명을 보는 사람으로(다른 테스트와 겹치지 않게)
  const [viewer] = await query(
    `SELECT a.id AS "id" FROM accounts a WHERE a.role = 'STUDENT' AND a.login_id LIKE 'sample-%'
        AND NOT EXISTS (SELECT 1 FROM friendships f WHERE a.id IN (f.requester_id, f.addressee_id))
      ORDER BY a.login_id DESC FETCH FIRST 1 ROWS ONLY`,
  );
  const token = signToken(viewer.id);
  const addGoal = (roadmapId, year) => inTransaction((conn) => conn.execute(
    `INSERT INTO milestones (roadmap_id, year_after_graduation, kind, title, sort_order) VALUES (:roadmapId, :year, 'OTHER', :title, 99)`,
    { roadmapId, year, title: TITLE },
  ));
  const setFriend = (status) => inTransaction(async (conn) => {
    await conn.execute(`DELETE FROM friendships WHERE (requester_id = :a AND addressee_id = :b) OR (requester_id = :b AND addressee_id = :a)`,
      { a: viewer.id, b: friendsOnly.ownerId });
    if (status) await conn.execute(`INSERT INTO friendships (requester_id, addressee_id, status) VALUES (:a, :b, :status)`,
      { a: viewer.id, b: friendsOnly.ownerId, status });
  });
  const found = async () => (await get(`/explore/milestone-suggestions?jobId=${target.jobId}`, token)).body.items.find((m) => m.title === TITLE);
  const clean = () => inTransaction((conn) => conn.execute(`DELETE FROM milestones WHERE title = :title`, { title: TITLE }));
  await clean();
  try {
    // 공개 1명 + 친구 공개 1명: 친구 공개를 세지 않으면 1명이라 나오지 않음
    await addGoal(publicA.roadmapId, 1);
    await addGoal(friendsOnly.roadmapId, 1);
    assert.equal(await found(), undefined, "비친구");
    await setFriend("ACCEPTED");
    assert.equal(await found(), undefined, "수락된 친구");
    await setFriend(null);
    assert.equal(await found(), undefined, "친구 삭제 후");
    // 같은 공개 졸업생이 2년 차에도 넣어도 1명
    await addGoal(publicA.roadmapId, 2);
    assert.equal(await found(), undefined, "작성자 한 명");
    // 다른 공개 졸업생이 넣으면 2명으로 나오고, 친구 공개 1명은 여전히 세지 않음
    await addGoal(publicB.roadmapId, 1);
    await setFriend("ACCEPTED");
    assert.equal((await found())?.count, 2);
  } finally {
    await setFriend(null);
    await clean();
  }
});
