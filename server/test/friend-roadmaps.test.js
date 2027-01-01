import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import oracledb from "oracledb";
import bcrypt from "bcryptjs";
import { app } from "../src/app.js";
import { initPool, closePool, query, inTransaction } from "../src/db.js";

let server, tracks, hash;
const password = randomUUID();

before(async () => {
  await initPool();
  tracks = await query('SELECT id AS "id" FROM tracks ORDER BY id FETCH FIRST 2 ROWS ONLY');
  hash = await bcrypt.hash(password, 4);
  server = app.listen(0);
});
after(async () => {
  server?.close();
  await closePool();
});

// 병렬 실행 중 관리자 통계에 임시 계정이 포함되지 않도록 각 테스트의 HTTP 요청은
// 하나의 실제 Oracle 트랜잭션을 공유한다. SQL은 그대로 실행하고 종료 시 전부 롤백한다.
beforeEach(async (t) => {
  const conn = await oracledb.getConnection();
  t.after(async () => {
    try {
      await conn.rollback();
    } finally {
      await conn.close();
    }
  });
  t.mock.method(oracledb, "getConnection", async () => ({
    execute: conn.execute.bind(conn),
    executeMany: conn.executeMany.bind(conn),
    async commit() {},
    async close() {},
  }));
});

async function api(user, method, path, body, expected = 200) {
  const res = await fetch(`http://localhost:${server.address().port}/api/v1${path}`, {
    method,
    headers: {
      ...(user && { Authorization: "Bearer " + user.token }),
      ...(body && { "Content-Type": "application/json" }),
      ...(path.endsWith("import") || path.endsWith("imports") ? { "Idempotency-Key": randomUUID() } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  assert.equal(res.status, expected, `${method} ${path}: ${JSON.stringify(data?.error)}`);
  if (method === "GET" && path.startsWith("/friends/") && expected === 200) {
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
  return data;
}

async function account(role = "STUDENT") {
  const loginId = "test-" + randomUUID();
  await inTransaction((conn) => conn.execute(
    `INSERT INTO accounts (login_id, password_hash, role, display_name, grade_level, admission_year)
     VALUES (:loginId, :hash, :role, '테스트', 2, 2025)`, { loginId, hash, role },
  ));
  const { accessToken, account } = await api(null, "POST", "/auth/login", { loginId, password });
  return { token: accessToken, id: account.id };
}

async function request(a, b) {
  b.invite ??= await api(b, "POST", "/me/friend-invites", undefined, 201);
  const { inviteCode } = b.invite;
  return (await api(a, "POST", "/friend-requests", { inviteCode }, 201)).id;
}
const decide = (b, id, status = "ACCEPTED") => api(b, "PATCH", "/friend-requests/" + id, { status });
const page = (user, id, suffix = "", status = 200) =>
  api(user, "GET", `/friends/${id}/roadmaps${suffix}`, undefined, status);
const create = (user) => api(user, "POST", "/roadmaps", {
  title: "친구 목록 " + randomUUID(), primaryTrackId: tracks[0].id, secondaryTrackId: tracks[1].id,
}, 201);
const empty = { items: [], nextCursor: null };

test("친구 전용 이름은 시간표와 무관하고 커뮤니티 글·댓글은 친구에게도 익명이다", async () => {
  const a = await account(), b = await account();
  const id = await request(a, b);
  await decide(b, id);
  const friend = async () => (await api(b, "GET", "/me/friends")).items.find(r => r.id === id);
  const [track] = await query('SELECT name AS "name" FROM tracks WHERE id = :1', [tracks[0].id]);
  await inTransaction(conn => conn.execute(
    "UPDATE accounts SET actual_primary_track_id = :track WHERE id = :id", { track: tracks[0].id, id: a.id }));
  const row = await friend();
  assert.equal(row.timetableSharing.canView, false);
  assert.deepEqual(row.user, { id: a.id, label: "테스트" });
  const [course] = await query('SELECT id AS "id" FROM courses FETCH FIRST 1 ROW ONLY');
  const post = await api(a, "POST", "/community/posts", {
    trackId: String(tracks[0].id), category: "ACADEMIC", title: "학기 계획", content: "과목 추천", courseIds: [String(course.id)],
  }, 201);
  const path = "/community/posts/" + post.id;
  await api(a, "POST", path + "/comments", { content: "추가 질문" }, 201);
  const detail = await api(b, "GET", path);
  assert.equal(detail.courseTags.length, 1);
  const anonymous = { displayName: "익명", affiliation: track.name };
  assert.deepEqual(detail.author, anonymous);
  assert.deepEqual((await api(b, "GET", path + "/comments")).items[0].author, anonymous);
  await inTransaction(conn => conn.execute("UPDATE accounts SET display_name = '   ' WHERE id = :1", [a.id]));
  assert.deepEqual((await friend()).user, { id: a.id, label: "사용자 " + a.id });
});

test("관계 당사자와 수락 상태, 활성 계정, 요청 형식을 매번 확인한다", async () => {
  const a = await account(), b = await account(), c = await account();
  const old = await request(a, b);
  const missing = await page(a, "9999999999", "", 404);
  assert.equal(missing.error.code, "NOT_FOUND");
  assert.deepEqual(await page(a, old, "", 404), missing);
  await decide(b, old, "REJECTED");
  assert.deepEqual(await page(b, old, "", 404), missing);
  const id = await request(a, b);
  await decide(b, id);
  await create(a);
  await page(null, id, "", 401);
  await page(await account("ADMIN"), id, "", 403);
  assert.deepEqual(await page(c, id, "", 404), missing);
  assert.deepEqual(await page(b, "abc", "", 404), missing);
  for (const q of ["limit=0", "limit=51", "limit=1.5", "cursor=bad", "cursor=0", "ownerId=2", "view=sent"]) {
    assert.equal((await page(b, id, "?" + q, 400)).error.code, "INVALID_REQUEST");
  }
  await inTransaction((conn) => conn.execute("UPDATE accounts SET status = 'INACTIVE' WHERE id = :id", { id: a.id }));
  assert.deepEqual(await page(b, id, "", 404), missing);
  await page(a, id, "", 401);
});

test("양방향 상대방만 조회하고 시간표 동의와 무관하게 최소 요약과 커서를 반환한다", async () => {
  const a = await account(), b = await account("ALUMNI"), c = await account();
  const id = await request(a, b);
  await decide(b, id);
  await decide(b, await request(c, b));
  await create(c);
  const own = await create(b);
  assert.deepEqual(await page(b, id), empty);
  assert.equal((await page(a, id)).items[0].id, own.id);
  await api(b, "PATCH", `/roadmaps/${own.id}/visibility`, { visibility: "PUBLIC", showEmail: true });
  assert.deepEqual((await page(a, id)).items.map((r) => [r.id, r.visibility]), [[own.id, "PUBLIC"]]);
  const first = await create(a), last = await create(a);
  await api(a, "PATCH", `/roadmaps/${first.id}/visibility`, { visibility: "PUBLIC", showName: true });
  const relation = (await api(b, "GET", "/me/friends")).items.find((x) => x.user.id === a.id);
  assert.equal(relation.id, id);
  const result = await page(b, relation.id, "?limit=1");
  const { title, primaryTrack, secondaryTrack, job, updatedAt } = last;
  assert.deepEqual(result, {
    items: [{ id: last.id, title, primaryTrack, secondaryTrack, job, updatedAt, visibility: "FRIENDS" }],
    nextCursor: last.id,
  });
  await create(a);
  const next = await page(b, id, "?limit=1&cursor=" + result.nextCursor);
  assert.deepEqual(next.items.map((r) => r.id), [first.id]);
  assert.equal(next.items[0].visibility, "PUBLIC");
  assert.equal(next.nextCursor, null);
  assert.deepEqual(await page(b, id, "?cursor=" + first.id), empty);
  for (const enabled of [true, false]) {
    await api(a, "PATCH", `/friends/${id}/timetable-sharing`, { enabled });
    assert.deepEqual((await page(b, id)).items.slice(1).map((r) => r.id), [last.id, first.id]);
  }
  await api(a, "DELETE", "/roadmaps/" + first.id, undefined, 204);
  assert.deepEqual(await page(b, id, "?cursor=" + last.id), empty);
});

test("공개 범위 변경과 친구 삭제·재수락 시 목록과 상세 및 가져오기 권한을 다시 적용한다", async () => {
  const a = await account(), b = await account();
  const id = await request(a, b);
  await decide(b, id);
  const source = await create(a), target = await create(b);
  const card = await api(a, "POST", `/roadmaps/${source.id}/items`, {
    termId: source.terms[0].id, kind: "EXTERNAL", customTitle: "활동",
  }, 201);
  const detail = "/shared/roadmaps/" + source.id;
  assert.equal((await page(b, id)).items[0].id, source.id);
  assert.equal((await api(b, "GET", detail)).id, source.id);
  for (const visibility of ["PRIVATE", "FRIENDS", "PUBLIC", "FRIENDS", "ANONYMOUS", "FRIENDS", "PRIVATE", "PUBLIC", "PRIVATE", "ANONYMOUS", "FRIENDS"]) {
    await api(a, "PATCH", `/roadmaps/${source.id}/visibility`, {
      visibility, showName: visibility === "PUBLIC",
    });
    const list = await page(b, id);
    if (["PUBLIC", "FRIENDS"].includes(visibility)) {
      assert.deepEqual(list.items.map((r) => [r.id, r.visibility]), [[source.id, visibility]]);
    } else assert.deepEqual(list, empty);
    const shared = await api(b, "GET", detail, undefined, visibility === "PRIVATE" ? 404 : 200);
    if (visibility === "ANONYMOUS") {
      assert.equal(shared.author.displayName, null);
      assert.equal(shared.author.email, null);
    }
    const publicPage = await api(b, "GET", "/public/roadmaps?limit=50");
    assert.equal(publicPage.items.some((r) => r.id === source.id), ["ANONYMOUS", "PUBLIC"].includes(visibility));
  }
  const another = await create(a);
  const { nextCursor } = await page(b, id, "?limit=1");
  assert.equal(nextCursor, another.id);
  await api(b, "DELETE", "/friends/" + id, undefined, 204);
  await page(b, id, "?cursor=" + nextCursor, 404);
  await api(b, "GET", detail, undefined, 404);
  await api(b, "POST", "/roadmaps/imports", { sourceRoadmapId: source.id }, 404);
  await api(b, "POST", `/roadmaps/${target.id}/items/import`, {
    sourceItemId: card.id, termId: target.terms[0].id,
  }, 404);
  await api(a, "PATCH", `/roadmaps/${another.id}/visibility`, { visibility: "PRIVATE" });
  const fresh = await request(b, a);
  await decide(a, fresh);
  assert.notEqual(fresh, id);
  await page(b, id, "", 404);
  assert.deepEqual((await page(b, fresh)).items.map((r) => r.id), [source.id]);
});
