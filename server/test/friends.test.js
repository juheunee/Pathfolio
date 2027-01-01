// 시드의 수락 쌍은 건드리지 않는다. 재학생·졸업생 사이에 기존 행이 있으면 쓰기 전에 중단한다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { listFriends } from "../src/friend-store.js";
import { randomUUID } from "node:crypto";
import { signToken } from "../src/auth.js";
import { app } from "../src/app.js";
import { initPool, closePool, query, inTransaction } from "../src/db.js";

let server, a, b, c, admin;
const relations = new Set();
const maps = new Set();

async function api(user, method, path, body, expected = 200) {
  const res = await fetch(`http://localhost:${server.address().port}/api/v1${path}`, {
    method,
    headers: {
      ...(user && { Authorization: "Bearer " + user.token }),
      ...(body && { "Content-Type": "application/json" }),
      ...(path.endsWith("/import") || path.endsWith("/imports") ? { "Idempotency-Key": randomUUID() } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  if (res.status === 201 && path === "/friend-requests") relations.add(data.id);
  if (res.status === 201 && ["/roadmaps", "/roadmaps/imports"].includes(path)) maps.add(data.id);
  if (expected !== null) assert.equal(res.status, expected, `${method} ${path}: ${res.status} ${data?.error?.code ?? ""}`);
  return expected === null ? { status: res.status, data } : data;
}

test("친구 목록에 이름이 누락되면 가명으로 대체하고 요청 목록에서는 이름을 조회하지 않는다", async () => {
  for (const view of ["friends", "received", "sent"]) {
    const conn = { async execute(sql) {
      assert.equal(sql.includes("a.display_name"), view === "friends");
      return { rows: [{ id: 81, peerId: 12, status: view === "friends" ? "ACCEPTED" : "PENDING",
        displayName: view === "friends" ? null : "표시 금지" }] };
    } };
    const page = await listFriends(conn, 1, { view, limit: 20 });
    assert.deepEqual(page.items[0].user, { id: "12", label: "사용자 12" });
  }
});

async function login(loginId) {
  const result = await api(null, "POST", "/auth/login", { loginId, password: process.env.DEMO_PASSWORD });
  return { id: result.account.id, token: result.accessToken, name: result.account.displayName };
}

const pair = () => query(
  `SELECT id AS "id", status AS "status" FROM friendships
    WHERE (requester_id = :a AND addressee_id = :b) OR (requester_id = :b AND addressee_id = :a)`,
  { a: Number(a.id), b: Number(b.id) },
);
const send = (user, target, expected = 201) => api(user, "POST", "/friend-requests", target.code, expected);
const preview = (user, target) => api(user, "POST", "/friend-requests/preview", target.code);
const decide = (user, id, status, expected = 200) => api(user, "PATCH", "/friend-requests/" + id, { status }, expected);
const remove = (user, id, expected = 204) => api(user, "DELETE", "/friends/" + id, undefined, expected);
const cancel = (user, id, expected = 204) => api(user, "DELETE", "/friend-requests/" + id, undefined, expected);
const list = async (user, view = "friends") => (await api(user, "GET", "/me/friends?view=" + view)).items;

before(async () => {
  await initPool();
  server = app.listen(0);
  [a, b, c, admin] = await Promise.all(["demo-enrolled", "demo-alumni", "demo-freshman", "demo-admin"].map(login));
  assert.deepEqual(await pair(), []);
  for (const user of [a, b]) {
    const { inviteCode, expiresAt } = await api(user, "POST", "/me/friend-invites", undefined, 201);
    assert.ok(Date.parse(expiresAt) > Date.now());
    user.code = { inviteCode };
  }
});

after(async () => {
  server?.close();
  try {
    await inTransaction(async (conn) => {
      for (const id of relations) await conn.execute("DELETE FROM friendships WHERE id = :id", { id });
      for (const id of maps) await conn.execute("DELETE FROM roadmaps WHERE id = :id", { id });
    });
  } finally {
    await closePool();
  }
});

test("초대 코드 정확히 일치하는 한 명만 확인하며 비로그인·관리자·본인·위조 입력은 차단", async () => {
  for (const [method, path] of [["GET", "/me/friends"], ["POST", "/me/friend-invites"],
    ["POST", "/friend-requests/preview"], ["POST", "/friend-requests"], ["PATCH", "/friend-requests/1"],
    ["DELETE", "/friend-requests/1"], ["DELETE", "/friends/1"]]) {
    await api(null, method, path, undefined, 401);
    await api(admin, method, path, undefined, 403);
  }
  const result = await preview(a, b);
  const repeated = await api(b, "POST", "/me/friend-invites");
  assert.ok(repeated.inviteCode === b.code.inviteCode);
  await api({ token: repeated.inviteCode }, "GET", "/me/friends", undefined, 401);
  assert.deepEqual(result, { user: { id: b.id, label: "사용자 " + b.id }, relation: "NONE", requestable: true, relationshipId: null });
  for (const inviteCode of ["", " ", "x".repeat(23)]) {
    await api(a, "POST", "/friend-requests/preview", { inviteCode }, 400);
  }
  await api(a, "POST", "/friend-requests", { ...b.code, requesterId: c.id }, 400);
  await api(a, "POST", "/friend-requests", { inviteCode: "x".repeat(22) }, 404);
  await send(a, a, 400);
  await api(a, "GET", "/me/friends?limit=51", undefined, 400);
  await api(a, "GET", "/me/friends?accountId=1", undefined, 400);
  await decide(c, "9999999999", "ACCEPTED", 404);
});

test("요청 방향, 양쪽 목록, 거절 후 새 ID와 취소, 제3자 및 잘못된 상태 차단", async () => {
  const { id } = await send(a, b);
  assert.deepEqual(await pair(), [{ id: Number(id), status: "PENDING" }]);
  assert.equal((await preview(a, b)).relation, "SENT");
  assert.equal((await preview(b, a)).relation, "RECEIVED");
  const sent = (await list(a, "sent")).find((r) => r.id === id);
  const received = (await list(b, "received")).find((r) => r.id === id);
  assert.ok(sent.canCancel && !sent.canAccept && !sent.canReject);
  assert.ok(!received.canCancel && received.canAccept && received.canReject);
  assert.ok(Date.parse(sent.requestedAt));
  assert.deepEqual(sent.user, { id: b.id, label: "사용자 " + b.id });
  assert.deepEqual(received.user, { id: a.id, label: "사용자 " + a.id });
  assert.equal((await list(c, "received")).some((r) => r.id === id), false);
  assert.equal((await send(a, b, 409)).error.code, "ALREADY_EXISTS");
  assert.equal((await send(b, a, 409)).error.code, "STATE_CONFLICT");
  await decide(a, id, "ACCEPTED", 404);
  await decide(c, id, "ACCEPTED", 404);
  await decide(b, id, "PENDING", 400);
  await cancel(c, id, 404);
  await cancel(b, id, 404);
  await remove(a, id, 409);
  await decide(b, id, "REJECTED");
  assert.deepEqual(await pair(), [{ id: Number(id), status: "REJECTED" }]);
  await decide(b, id, "ACCEPTED", 409);
  assert.equal((await preview(a, b)).relation, "NONE");
  for (const user of [a, b]) {
    for (const view of ["sent", "received", "friends"]) assert.ok(!(await list(user, view)).some((r) => r.id === id));
  }
  const retry = await send(a, b);
  assert.notEqual(retry.id, id);
  await decide(b, id, "ACCEPTED", 404);
  await cancel(a, retry.id);
  assert.deepEqual(await pair(), []);
  assert.ok(!(await list(b, "received")).some((r) => r.id === retry.id));
});

test("동일 방향과 역방향 동시 전송은 한 행만 생성하고, 수락과 취소 중 한 작업만 성공", async () => {
  for (const [x, y] of [[a, b], [b, a]]) {
    const results = await Promise.all([send(a, b, null), send(x, y, null)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    const { id } = results.find((r) => r.status === 201).data;
    assert.deepEqual(await pair(), [{ id: Number(id), status: "PENDING" }]);
    const [sender, receiver] = results[0].status === 201 ? [a, b] : [x, y];
    const [accepted, cancelled] = await Promise.all([decide(receiver, id, "ACCEPTED", null), cancel(sender, id, null)]);
    if (accepted.status === 200) {
      assert.equal(cancelled.status, 409);
      await remove(receiver, id);
    } else {
      assert.equal(accepted.status, 404);
      assert.equal(cancelled.status, 204);
    }
    assert.deepEqual(await pair(), []);
  }
});

test("AT-02 수락·재로그인·비공개 전환·삭제에 따라 상세와 두 가져오기 권한이 즉시 바뀐다", async () => {
  const records = () => query(
    'SELECT id AS "id" FROM academic_records WHERE account_id IN (:a, :b) ORDER BY id',
    { a: Number(a.id), b: Number(b.id) },
  );
  const originalRecords = await records();
  const tracks = await query('SELECT id AS "id" FROM tracks ORDER BY id FETCH FIRST 2 ROWS ONLY');
  const create = (user) => api(user, "POST", "/roadmaps", {
    title: "친구 검증 " + randomUUID(), primaryTrackId: tracks[0].id, secondaryTrackId: tracks[1].id,
  }, 201);
  const source = await create(a);
  const target = await create(b);
  const card = await api(a, "POST", `/roadmaps/${source.id}/items`, {
    termId: source.terms[0].id, kind: "EXTERNAL", customTitle: "시연 활동",
  }, 201);
  const detail = "/shared/roadmaps/" + source.id;
  const visibility = (value) => api(a, "PATCH", `/roadmaps/${source.id}/visibility`, { visibility: value });
  async function verify(allowed) {
    await api(a, "GET", detail);
    await api(b, "GET", detail, undefined, allowed ? 200 : 404);
    await api(b, "GET", "/roadmaps/" + source.id, undefined, 404);
    const page = await api(b, "GET", "/public/roadmaps?sort=RECENT&limit=50");
    assert.ok(!page.items.some((r) => r.id === source.id));
    const copy = await api(b, "POST", "/roadmaps/imports", { sourceRoadmapId: source.id }, allowed ? 201 : 404);
    if (allowed) assert.equal(copy.visibility, "PRIVATE");
    await api(b, "POST", `/roadmaps/${target.id}/items/import`, {
      sourceItemId: card.id, termId: target.terms[0].id,
    }, allowed ? 201 : 404);
  }
  await verify(false);
  const rejected = await send(a, b);
  await verify(false);
  await decide(b, rejected.id, "REJECTED");
  await verify(false);
  const { id } = await send(a, b);
  await decide(b, id, "ACCEPTED");
  await decide(b, id, "REJECTED", 409);
  await cancel(a, id, 409);
  await remove(c, id, 404);
  assert.deepEqual(await pair(), [{ id: Number(id), status: "ACCEPTED" }]);
  b.token = (await login("demo-alumni")).token;
  const confirmed = await preview(b, a);
  assert.equal(confirmed.relation, "FRIENDS");
  assert.deepEqual(confirmed.user, { id: a.id, label: "사용자 " + a.id });
  await send(b, a, 409);
  assert.ok(a.name && b.name && a.name !== b.name);
  assert.deepEqual((await list(a)).find((r) => r.id === id).user, { id: b.id, label: b.name });
  assert.deepEqual((await list(b)).find((r) => r.id === id).user, { id: a.id, label: a.name });
  const first = await api(a, "GET", "/me/friends?limit=1");
  assert.equal(first.items.length, 1);
  assert.equal(first.nextCursor, id);
  const next = await api(a, "GET", "/me/friends?limit=1&cursor=" + first.nextCursor);
  assert.ok(next.items.length === 1 && next.items[0].id !== id);
  assert.deepEqual(Object.keys(first.items[0].user).sort(), ["id", "label"]);
  assert.ok(!(await list(a, "sent")).some((r) => r.id === id));
  assert.ok(!(await list(b, "received")).some((r) => r.id === id));
  await verify(true);
  await visibility("PRIVATE");
  await verify(false);
  await visibility("FRIENDS");
  await remove(a, id);
  await verify(false);
  assert.equal((await api(a, "GET", detail)).importCount, 2);
  assert.deepEqual(await pair(), []);
  for (const user of [a, b]) assert.ok(!(await list(user)).some((r) => r.id === id));
  const again = await send(b, a);
  assert.deepEqual((await list(a, "received")).find(r => r.id === again.id).user, { id: b.id, label: "사용자 " + b.id });
  assert.deepEqual((await list(b, "sent")).find(r => r.id === again.id).user, { id: a.id, label: "사용자 " + a.id });
  await decide(a, again.id, "ACCEPTED");
  assert.deepEqual((await list(a)).find(r => r.id === again.id).user, { id: b.id, label: b.name });
  await remove(a, again.id);
  assert.deepEqual(await pair(), []);
  assert.deepEqual(await records(), originalRecords);
  await api(b, "GET", "/roadmaps/" + target.id);
});

test("없는 초대 코드 반복 검색은 계정별로 제한한다", async () => {
  const input = { inviteCode: "x".repeat(22) };
  for (let i = 0; i < 30; i++) await api(c, "POST", "/friend-requests/preview", input, 404);
  await api(c, "POST", "/friend-requests", input, 429);
  assert.equal((await preview(b, a)).relation, "NONE");
});

// 통계 테스트가 동시에 세는 계정 수를 바꾸지 않고 시드에 없는 관계만 만든다.
async function accessPair(t) {
  const [owner, viewer] = await query(
    `SELECT id AS "id", display_name AS "name" FROM accounts
      WHERE login_id IN ('sample-005', 'sample-006') AND is_sample = TRUE ORDER BY login_id`,
  );
  for (const user of [owner, viewer]) user.token = signToken(user.id);
  const invite = await api(owner, "POST", "/me/friend-invites", undefined, null);
  assert.ok([200, 201].includes(invite.status));
  owner.code = { inviteCode: invite.data.inviteCode };
  assert.equal((await preview(viewer, owner)).relation, "NONE");
  const { id } = await send(viewer, owner);
  await decide(owner, id, "ACCEPTED");
  t.after(() => inTransaction((conn) => conn.execute("DELETE FROM friendships WHERE id=:id", { id })));
  return { owner, viewer, id };
}

test("AT-02 공개 범위 변경과 친구 삭제 후 실패한 가져오기는 집계·원본·기존 복사본을 바꾸지 않는다", async (t) => {
  const { owner, viewer, id } = await accessPair(t);
  const tracks = await query("SELECT id FROM tracks ORDER BY id FETCH FIRST 2 ROWS ONLY");
  const create = (user) => api(user, "POST", "/roadmaps", {
    title: "권한 검증 " + randomUUID(), primaryTrackId: tracks[0].ID, secondaryTrackId: tracks[1].ID,
  }, 201);
  const source = await create(owner);
  const target = await create(viewer);
  const path = "/roadmaps/" + source.id;
  const detail = "/shared" + path;
  const card = await api(owner, "POST", path + "/items", {
    termId: source.terms[0].id, kind: "EXTERNAL", customTitle: "공유한 활동",
  }, 201);
  await api(owner, "POST", path + "/milestones", {
    yearAfterGraduation: 1, kind: "EMPLOYMENT", title: "공유한 목표",
  }, 201);
  const set = (visibility) => api(owner, "PATCH", path + "/visibility",
    visibility === "PUBLIC" ? { visibility, showName: true } : { visibility });
  const full = (status) => api(viewer, "POST", "/roadmaps/imports", { sourceRoadmapId: source.id }, status);
  const single = (status) => api(viewer, "POST", "/roadmaps/" + target.id + "/items/import",
    { sourceItemId: card.id, termId: target.terms[0].id }, status);

  for (const visibility of ["PUBLIC", "ANONYMOUS", "PUBLIC"]) {
    await set(visibility);
    const friendDetail = await api(viewer, "GET", detail);
    assert.equal(friendDetail.author.displayName, visibility === "PUBLIC" ? owner.name : null);
    assert.equal(friendDetail.author.email, null);
    const shared = await api(c, "GET", detail);
    assert.equal(shared.author.displayName, visibility === "PUBLIC" ? owner.name : null);
    assert.equal(shared.author.email, null);
    assert.equal(shared.milestones[0].title, "공유한 목표");
    assert.equal(shared.terms[0].items[0].title, "공유한 활동");
  }
  await set("FRIENDS");
  await api(c, "GET", detail, undefined, 404);
  await api(viewer, "GET", detail);
  const original = await api(owner, "GET", path);
  const copy = await full(201);
  await single(201);
  const saved = await api(viewer, "GET", "/roadmaps/" + target.id);
  const inventory = async () => (await api(viewer, "GET", "/me/roadmaps")).items.map((r) => r.id).sort();
  const ids = await inventory();
  assert.equal(copy.visibility, "PRIVATE");
  assert.equal(copy.milestones[0].title, "공유한 목표");
  assert.equal(copy.terms[0].items[0].title, "공유한 활동");
  assert.equal((await api(owner, "GET", detail)).importCount, 2);

  async function denied() {
    await api(viewer, "GET", detail, undefined, 404);
    await full(404);
    await single(404);
    assert.equal((await api(owner, "GET", detail)).importCount, 2);
    assert.deepEqual(await inventory(), ids);
    assert.deepEqual(await api(viewer, "GET", "/roadmaps/" + target.id), saved);
    assert.deepEqual(await api(viewer, "GET", "/roadmaps/" + copy.id), copy);
  }
  await set("PRIVATE");
  await denied();
  await set("FRIENDS");
  await api(viewer, "GET", detail);
  await remove(owner, id);
  await denied();
  const current = await api(owner, "GET", path);
  assert.deepEqual(current.terms, original.terms);
  assert.deepEqual(current.milestones, original.milestones);
});

test("양방향 공유와 철회 시 양쪽 목록·설정·시간표 조회 권한이 일치한다", async (t) => {
  const { owner, viewer, id } = await accessPair(t);
  const table = "/friends/" + id + "/timetable";
  const settings = table + "-sharing";
  const share = (user, enabled) => api(user, "PATCH", settings, { enabled });
  async function check(user, out, incoming) {
    const flags = { sharingWithFriend: out, sharedByFriend: incoming, canView: incoming, canCompare: out && incoming };
    const row = (await list(user)).find((item) => item.id === id);
    assert.deepEqual(row.timetableSharing, flags);
    const state = await api(user, "GET", settings);
    for (const [key, value] of Object.entries(flags)) assert.equal(state[key], value, key);
    const result = await api(user, "GET", table, undefined, incoming ? 200 : 404);
    if (incoming) assert.equal(result.coverage, "UNKNOWN");
  }
  for (const [out, incoming] of [[false, false], [true, false], [true, true], [false, true]]) {
    await share(owner, out);
    await share(viewer, incoming);
    await check(owner, out, incoming);
    await check(viewer, incoming, out);
  }
});
