import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import oracledb from "oracledb";
import { app } from "../src/app.js";
import { initPool, closePool, inTransaction, query } from "../src/db.js";

let server, base, a, b, admin, primary, secondary, trackName, freshman;
const created = [];
const tag = randomUUID();
const posts = "/community/posts";
const comments = "/community/comments";

async function call(token, method, path, status, body) {
  const res = await fetch(base + path, {
    method, headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
    body: JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  if (path === posts && method === "POST" && res.status === 201) created.push(Number(data.id));
  assert.equal(res.status, status, `${method} ${path} → ${res.status} ${data?.error?.message ?? ""}`);
  return data;
}

const get = (token, path, status = 200) => call(token, "GET", path, status);
const login = async (loginId) => (await call(null, "POST", "/auth/login", 200,
  { loginId, password: process.env.DEMO_PASSWORD })).accessToken;
const draft = (fields = {}) => ({ trackId: primary, category: "ACADEMIC", title: tag, content: "학업 질문", ...fields });
const post = (fields, token = a) => call(token, "POST", posts, 201, draft(fields));
const sql = (statement, binds) => inTransaction((conn) => conn.execute(statement, binds));

before(async () => {
  await initPool();
  server = app.listen(0);
  base = `http://localhost:${server.address().port}/api/v1`;
  a = await login("demo-enrolled");
  b = await login("demo-freshman");
  admin = await login("demo-admin");
  const me = await get(a, "/me");
  primary = me.actualPrimaryTrack.id;
  secondary = me.actualSecondaryTrack.id;
  trackName = me.actualPrimaryTrack.name;
  freshman = (await get(b, "/me")).department.name + " 1학년";
});

after(async () => {
  server?.close();
  try {
    await inTransaction(async (conn) => {
      for (const id of created) {
        await conn.execute("DELETE FROM community_comments WHERE post_id = :id", { id });
        await conn.execute("DELETE FROM community_posts WHERE id = :id", { id });
      }
    });
  } finally {
    await closePool();
  }
});

test("트랙 미배정은 전체, 기본은 실제 1트랙. 다른 트랙에 작성해도 학적은 유지", async () => {
  const me = await get(a, "/me");
  assert.equal((await get(b, "/me")).actualPrimaryTrack, null);
  const own = await post({ trackId: secondary, relatedTrackId: primary, content: "한".repeat(5000) });
  assert.equal(own.content.length, 5000);
  assert.equal(own.track.id, secondary);
  assert.equal(own.relatedTrack.id, primary);
  assert.ok(own.isMine && own.canEdit && own.canDelete);
  const feed = await get(a, posts + "?query=" + tag);
  assert.equal(feed.trackId, primary);
  assert.ok(!feed.items.some(p => p.id === own.id));
  const all = await get(b, posts + "?query=" + tag);
  assert.equal(all.trackId, null);
  const other = all.items.find(p => p.id === own.id);
  assert.equal(other.preview.length, 120);
  assert.ok(!("content" in other));
  assert.deepEqual(other.author, { displayName: "익명", affiliation: trackName });
  assert.equal(other.canEdit, false);
  assert.equal(other.canDelete, false);
  assert.equal((await get(a, "/me")).actualPrimaryTrack.id, me.actualPrimaryTrack.id);
  assert.equal((await get(a, "/me")).actualSecondaryTrack.id, me.actualSecondaryTrack.id);
  assert.equal((await get(b, posts + "/" + own.id)).content, own.content);
});

test("댓글 등록·수정·삭제, 재로그인, 소유권과 공개 댓글 수, 삭제된 부모 차단", async () => {
  const p = await post({ relatedTrackId: secondary });
  const path = posts + "/" + p.id;
  const thread = path + "/comments";
  const reply = await call(b, "POST", thread, 201, { content: " 조언 " });
  const target = comments + "/" + reply.id;
  assert.equal(reply.content, "조언");
  assert.equal(reply.postId, p.id);
  const fresh = await login("demo-enrolled");
  const first = (await get(fresh, thread)).items[0];
  assert.equal(first.isMine, false);
  assert.deepEqual(first.author, { displayName: "익명", affiliation: freshman });
  for (const row of [first, await get(b, path)]) {
    for (const key of ["authorId", "accountId", "loginId", "email", "gradeLevel", "actualPrimaryTrack", "role"]) {
      assert.ok(!(key in row) && !(key in row.author));
    }
  }
  for (const [who, url] of [[a, target], [b, path]]) {
    for (const method of ["PATCH", "DELETE"]) {
      const result = await call(who, method, url, 403, method === "PATCH" ? { content: "타인 수정" } : undefined);
      assert.equal(result.error.code, "FORBIDDEN");
    }
  }
  assert.equal((await get(a, path)).content, p.content);
  assert.equal((await get(b, thread)).items[0].content, "조언");
  const count = async (n) => {
    assert.equal((await get(a, path)).commentCount, n);
    assert.equal((await get(a, posts + "?query=" + tag)).items.find(row => row.id === p.id).commentCount, n);
    assert.equal((await get(a, thread)).items.length, n);
  };
  await count(1);
  const edit = await call(b, "PATCH", target, 200, { content: "답".repeat(1000) });
  assert.equal(edit.content.length, 1000);
  await call(b, "DELETE", target, 204);
  await count(0);
  await call(b, "PATCH", target, 404, { content: "다시" });
  const other = await call(b, "POST", thread, 201, { content: "다음" });
  const updated = await call(a, "PATCH", path, 200, { title: tag, content: "<b>질문</b>", category: "FREE", relatedTrackId: null });
  assert.equal(updated.relatedTrack, null);
  assert.equal(updated.category, "FREE");
  assert.equal(updated.content, "<b>질문</b>");
  await call(a, "DELETE", path, 204);
  await get(b, path, 404);
  await get(a, thread, 404);
  await call(b, "POST", thread, 404, { content: "답변" });
  await call(b, "DELETE", comments + "/" + other.id, 404);
  assert.ok(!(await get(a, posts + "?query=" + tag)).items.some(row => row.id === p.id));
  assert.equal((await query("SELECT COUNT(*) AS N FROM community_posts WHERE id=:id AND deleted_at IS NOT NULL",
    { id: Number(p.id) }))[0].N, 1);
});

test("배지는 게시판과 관계없이 작성자의 실제 1트랙, 학적이 바뀌면 이전 글도 변경", async () => {
  const other = await post({ trackId: secondary });
  assert.deepEqual(other.author, { displayName: "나", affiliation: trackName });
  await call(a, "POST", posts, 400, { ...draft(), affiliation: "다른 트랙" });

  const { id } = await get(b, "/me");
  const mine = await post({}, b);
  const reply = await call(b, "POST", posts + "/" + mine.id + "/comments", 201, { content: "답변" });
  assert.equal(reply.author.affiliation, freshman);
  const shown = async () => [(await get(a, posts + "/" + mine.id)).author.affiliation,
    (await get(a, posts + "/" + mine.id + "/comments")).items[0].author.affiliation];
  const setAccount = (fields, binds) => sql(`UPDATE accounts SET ${fields} WHERE id = :id`, { id: Number(id), ...binds });
  try {
    await setAccount("actual_primary_track_id = :trackId", { trackId: Number(primary) });
    assert.deepEqual(await shown(), [trackName, trackName]);
    await setAccount("actual_primary_track_id = NULL, grade_level = NULL");
    const department = freshman.replace(" 1학년", "");
    assert.deepEqual(await shown(), [department, department]);
  } finally {
    await setAccount("actual_primary_track_id = NULL, grade_level = 1");
  }
});

test("제목·본문 검색, 복합 조건, 동일 시각 정렬과 페이지 경계", async () => {
  const keyword = randomUUID();
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const p = await post({ title: i ? "질문" : keyword, content: i ? keyword : "내용", relatedTrackId: secondary, category: "PROJECT" }, b);
    ids.unshift(p.id);
    await sql("UPDATE community_posts SET created_at = TO_TIMESTAMP_TZ('2026-01-01 +00:00','YYYY-MM-DD TZH:TZM') WHERE id=:id",
      { id: Number(p.id) });
  }
  const path = posts + `?trackId=${primary}&relatedTrackId=${secondary}&category=PROJECT&query=${keyword}&limit=2`;
  const one = await get(a, path);
  assert.equal(one.nextCursor, ids[1]);
  const two = await get(a, path + "&cursor=" + one.nextCursor);
  assert.deepEqual([...one.items, ...two.items].map(r => r.id), ids);
  assert.equal(two.nextCursor, null);
  for (const condition of ["category=FREE", "trackId=" + secondary, "trackId=all&relatedTrackId=" + primary]) {
    assert.deepEqual((await get(a, posts + "?query=" + keyword + "&" + condition)).items, []);
  }
});

test("관리자 숨김 댓글은 집계에서 제외하고 숨긴 글은 소유자에게도 비공개", async () => {
  const p = await post();
  const path = posts + "/" + p.id;
  const thread = path + "/comments";
  const one = await call(b, "POST", thread, 201, { content: "첫째" });
  const two = await call(b, "POST", thread, 201, { content: "둘째" });
  assert.deepEqual((await get(a, thread)).items.map(c => c.id), [one.id, two.id]);
  await sql("UPDATE community_comments SET hidden_at=SYSTIMESTAMP WHERE id=:id", { id: Number(one.id) });
  assert.equal((await get(b, path)).commentCount, 1);
  assert.deepEqual((await get(b, thread)).items.map(c => c.id), [two.id]);
  await call(b, "PATCH", comments + "/" + one.id, 404, { content: "수정" });
  await sql("UPDATE community_posts SET hidden_at=SYSTIMESTAMP WHERE id=:id", { id: Number(p.id) });
  await get(a, path, 404);
  await get(b, thread, 404);
  await call(a, "PATCH", path, 404, { title: "수정" });
  await call(b, "POST", thread, 404, { content: "댓글" });
  await call(b, "PATCH", comments + "/" + two.id, 404, { content: "수정" });
  assert.ok(!(await get(b, posts + "?query=" + tag)).items.some(row => row.id === p.id));
});

test("토큰과 역할, 존재하지 않는 ID, 길이·공백·열거값·임의 필드를 검증한다", async () => {
  await get(null, posts, 401);
  await call(null, "POST", posts, 401, draft());
  await get(admin, posts, 403);
  await call(admin, "POST", posts, 403, draft());
  const missing = "9999999999";
  await get(a, posts + "/" + missing, 404);
  await call(a, "DELETE", comments + "/" + missing, 404);
  for (const qs of ["limit=0", "limit=51", "limit=1.5", "cursor=bad", "trackId=" + missing,
    "category=INVALID", "query=" + "x".repeat(51), "ownerId=1"]) await get(a, posts + "?" + qs, 400);
  for (const fields of [{ title: " " }, { title: "가".repeat(101) }, { content: " " }, { content: "가".repeat(5001) },
    { trackId: missing }, { relatedTrackId: missing }, { relatedTrackId: primary }, { category: "BAD" },
    { authorId: "1" }, { actualPrimaryTrack: secondary }, { hiddenAt: null }, { role: "ADMIN" }]) {
    await call(a, "POST", posts, 400, draft(fields));
  }
  const p = await post({ title: "가".repeat(100) });
  const path = posts + "/" + p.id;
  for (const body of [{}, { trackId: secondary }, { relatedTrackId: primary }, { authorId: "2" }, { hiddenAt: null }]) {
    await call(a, "PATCH", path, 400, body);
  }
  for (const body of [{ content: " " }, { content: "가".repeat(1001) }, { content: "댓글", authorId: "1" }]) {
    await call(b, "POST", path + "/comments", 400, body);
  }
});

test("교과목 3개, 교양 포함, 본문만 수정, 교체와 순서 변경, 전체 해제", async () => {
  const [x, y, z] = (await get(b, "/courses?category=MAJOR_ELECTIVE&limit=3")).items;
  const [lib] = (await get(b, "/courses?category=LIBERAL_GENERAL&limit=1")).items;
  const tags = (courses) => courses.map(({ id, code, name, credits }) => ({ id, code, name, credits }));
  const p = await post({ courseIds: [y.id, lib.id, x.id] });
  const path = posts + "/" + p.id;
  assert.deepEqual(p.courseTags, tags([y, lib, x]));
  assert.deepEqual((await call(a, "PATCH", path, 200, { content: "본문 변경" })).courseTags, p.courseTags);
  await call(b, "PATCH", path, 403, { courseIds: [] });
  await call(a, "PATCH", path, 200, { courseIds: [x.id, z.id, lib.id] });
  assert.deepEqual((await get(b, path)).courseTags, tags([x, z, lib]));
  assert.deepEqual(await query("SELECT course_id FROM community_post_courses WHERE post_id=:1 ORDER BY sort_order",
    [Number(p.id)]), [x, z, lib].map((c) => ({ COURSE_ID: Number(c.id) })));
  await call(a, "PATCH", path, 200, { courseIds: [] });
  assert.deepEqual((await get(b, path)).courseTags, []);
});

test("5개 허용, 비배열·잘못된 ID·중복·초과·미등록 과목 거부", async () => {
  const ids = (await get(a, "/courses?limit=6")).items.map((c) => c.id);
  const p = await post({ courseIds: ids.slice(0, 5) });
  assert.equal(p.courseTags.length, 5);
  for (const courseIds of [null, ids[0], [null], ["0"], ["1a"], [ids[0], Number(ids[0])], ids, ["9999999999"]]) {
    await call(a, "POST", posts, 400, draft({ courseIds }));
    await call(a, "PATCH", posts + "/" + p.id, 400, { courseIds, title: "실패" });
  }
  assert.deepEqual(await get(a, posts + "/" + p.id), p);
  await call(a, "POST", posts + "/" + p.id + "/comments", 400, { content: "댓글", courseIds: [] });
});

test("태그 유무와 무관한 커서·댓글 수, 페이지당 태그 SELECT 한 번, 삭제 후 과목 보존", async (t) => {
  const title = randomUUID();
  const courseIds = (await get(a, "/courses?limit=3")).items.map((c) => c.id);
  const last = await post({ title, courseIds });
  const middle = await post({ title });
  const first = await post({ title, courseIds });
  const path = posts + "/" + first.id;
  await call(b, "POST", path + "/comments", 201, { content: "댓글" });
  await call(a, "PATCH", path, 200, { courseIds: courseIds.slice().reverse() });
  const url = posts + "?category=ACADEMIC&trackId=" + primary + "&limit=2&query=" + title;
  const spy = t.mock.method(oracledb.Connection.prototype, "execute");
  const page = await get(b, url);
  const selects = spy.mock.calls.filter((c) => /FROM community_post_courses/i.test(c.arguments[0]));
  spy.mock.restore();
  assert.equal(selects.length, 1);
  assert.deepEqual(page.items.map((i) => i.id), [first.id, middle.id]);
  assert.deepEqual(page.items[0].courseTags, first.courseTags.slice().reverse());
  assert.equal(page.items[0].commentCount, 1);
  assert.deepEqual(page.items[1].courseTags, []);
  assert.deepEqual((await get(b, url + "&cursor=" + page.nextCursor)).items.map((i) => i.id), [last.id]);
  await call(a, "DELETE", path, 204);
  await get(b, path, 404);
  await call(a, "PATCH", path, 404, { courseIds: [] });
  assert.deepEqual((await get(b, url)).items.map((i) => i.id), [middle.id, last.id]);
  assert.deepEqual((await get(a, "/courses?limit=3")).items.map((c) => c.id), courseIds);
});

test("태그 두 번째 행에서 실제 PK 위반이 나면 글 생성과 기존 태그 교체 모두 롤백", async (t) => {
  const title = randomUUID();
  const courseIds = (await get(a, "/courses?limit=2")).items.map((c) => c.id);
  const p = await post({ courseIds: [courseIds[1]] });
  const original = oracledb.Connection.prototype.executeMany;
  let failures = 0;
  t.mock.method(oracledb.Connection.prototype, "executeMany", async function (statement, rows, ...args) {
    if (/INSERT INTO community_post_courses/i.test(statement)) {
      rows[1][1] = rows[0][1];
      try {
        return await original.call(this, statement, rows, ...args);
      } catch (err) {
        if (err.errorNum === 1) failures++;
        throw err;
      }
    }
    return original.call(this, statement, rows, ...args);
  });
  await call(a, "POST", posts, 500, draft({ title, courseIds }));
  await call(a, "PATCH", posts + "/" + p.id, 500, { courseIds, title });
  assert.equal(failures, 2);
  assert.deepEqual(await query("SELECT id FROM community_posts WHERE title=:1", [title]), []);
  assert.deepEqual(await get(a, posts + "/" + p.id), p);
});
