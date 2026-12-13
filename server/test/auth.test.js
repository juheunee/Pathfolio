// 로그인, 본인 정보, 로드맵 저장·재조회 통합 테스트(로컬 Oracle 에 db:migrate, db:seed 적용 후 실행)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import oracledb from "oracledb";
import { app } from "../src/app.js";
import { initPool, closePool, withConnection, query } from "../src/db.js";

let server;
let baseUrl;

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
});

after(async () => {
  server.close();
  await closePool();
});

const post = (path, body) =>
  fetch(baseUrl + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function login(loginId) {
  const res = await post("/auth/login", { loginId, password: process.env.DEMO_PASSWORD });
  assert.equal(res.status, 200);
  return res.json();
}

const getMe = (token) => fetch(`${baseUrl}/me`, { headers: { Authorization: `Bearer ${token}` } });

test("시연 계정으로 로그인하면 accessToken과 문자열 ID, 학적 기준 모드를 받음", async () => {
  const body = await login("demo-enrolled");
  assert.ok(body.accessToken);
  assert.equal(typeof body.account.id, "string");
  assert.equal(body.account.role, "STUDENT");
  assert.equal(body.account.defaultMode, "ENROLLED");
  assert.equal(body.account.effectiveMode, "ENROLLED");
  assert.equal(body.account.passwordHash, undefined);
});

test("틀린 비밀번호와 없는 아이디는 같은 401 UNAUTHENTICATED", async () => {
  for (const loginId of ["demo-enrolled", "no-such-user"]) {
    const res = await post("/auth/login", { loginId, password: "wrong-password" });
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error.code, "UNAUTHENTICATED");
  }
});

test("아이디가 빠진 로그인 요청은 400 INVALID_REQUEST", async () => {
  const res = await post("/auth/login", { password: "x" });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, "INVALID_REQUEST");
});

test("토큰 없이 또는 잘못된 토큰으로 /me 를 부르면 401 UNAUTHENTICATED", async () => {
  for (const res of [await fetch(`${baseUrl}/me`), await getMe("not-a-token")]) {
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error.code, "UNAUTHENTICATED");
  }
});

test("/me 는 토큰 계정의 프로필을 돌려주고 신입생은 트랙 없이 FRESHMAN", async () => {
  const { accessToken } = await login("demo-freshman");
  const me = await (await getMe(accessToken)).json();
  assert.equal(me.loginId, "demo-freshman");
  assert.equal(me.defaultMode, "FRESHMAN");
  assert.equal(me.actualPrimaryTrack, null);
  assert.equal(me.department.collegeName, "IT공과대학");
});

test("졸업생은 JOB_SEEKER, 관리자는 모드 없음", async () => {
  assert.equal((await login("demo-alumni")).account.defaultMode, "JOB_SEEKER");
  assert.equal((await login("demo-admin")).account.effectiveMode, null);
});

test("로그인한 계정의 로드맵 1건을 저장하면 다른 연결에서 다시 읽힘", async () => {
  const { accessToken } = await login("demo-enrolled");
  const me = await (await getMe(accessToken)).json();
  const ownerId = Number(me.id);

  const roadmapId = await withConnection(async (conn) => {
    const newId = { dir: oracledb.BIND_OUT, type: oracledb.NUMBER };
    const r = await conn.execute(
      `INSERT INTO roadmaps (owner_id, title, primary_track_id, secondary_track_id)
       VALUES (:ownerId, '테스트 로드맵', :p, :s) RETURNING id INTO :newId`,
      { ownerId, p: Number(me.actualPrimaryTrack.id), s: Number(me.actualSecondaryTrack.id), newId },
    );
    const id = r.outBinds.newId[0];
    const t = await conn.execute(
      `INSERT INTO roadmap_terms (roadmap_id, plan_year, term_code) VALUES (:id, 1, '1') RETURNING id INTO :newId`,
      { id, newId },
    );
    await conn.execute(
      `INSERT INTO roadmap_items (roadmap_id, term_id, kind, course_id)
       VALUES (:id, :termId, 'COURSE', (SELECT id FROM courses WHERE code = 'CTE0001'))`,
      { id, termId: t.outBinds.newId[0] },
    );
    await conn.commit();
    return id;
  });

  try {
    const rows = await query(
      `SELECT r.owner_id AS "ownerId", r.visibility AS "visibility", t.term_code AS "termCode", c.code AS "courseCode"
         FROM roadmaps r
         JOIN roadmap_items i ON i.roadmap_id = r.id
         JOIN roadmap_terms t ON t.id = i.term_id
         JOIN courses c ON c.id = i.course_id
        WHERE r.id = :roadmapId`,
      { roadmapId },
    );
    assert.deepEqual(rows, [{ ownerId, visibility: "FRIENDS", termCode: "1", courseCode: "CTE0001" }]);
  } finally {
    await withConnection(async (conn) => {
      await conn.execute("DELETE FROM roadmaps WHERE id = :roadmapId", { roadmapId });
      await conn.commit();
    });
  }
});
