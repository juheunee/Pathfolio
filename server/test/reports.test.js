// 커뮤니티 신고와 관리자 처리. 작성 제한이 다른 테스트의 시연 계정에 걸리지 않도록 시드의 가상 학생 3명을 전용으로 사용
// 계정을 새로 만들면 동시에 실행되는 관리자 집계 테스트의 인원이 달라짐
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { signToken } from "../src/auth.js";
import { restrictionFrom } from "../src/community-restrictions.js";
import { closePool, initPool, inTransaction, query } from "../src/db.js";

// 시간표 테스트와 커뮤니티 예시 글이 쓰지 않는 가상 학생
const LOGIN_IDS = ["sample-038", "sample-039", "sample-040"];
let server, admin, writer, reader, other, trackId;

async function api(user, method, path, status, body) {
  const res = await fetch(`http://localhost:${server.address().port}/api/v1${path}`, {
    method,
    headers: { ...(user && { Authorization: "Bearer " + user.token }), ...(body && { "Content-Type": "application/json" }) },
    body: JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  assert.equal(res.status, status, `${method} ${path} → ${res.status} ${data?.error?.message ?? ""}`);
  return data;
}

const posts = "/community/posts";
const write = (user = writer, fields = {}) => api(user, "POST", posts, 201,
  { trackId, category: "FREE", title: "신고 시험 글", content: "처음 내용", ...fields });
const reply = (post, user = writer) => api(user, "POST", `${posts}/${post.id}/comments`, 201, { content: "신고 시험 댓글" });
const report = (user, target, status = 201, fields = {}) =>
  api(user, "POST", "/community/reports", status, { ...target, reason: "ABUSE", ...fields });
const decide = (item, status, expected = 200) =>
  api(admin, "PATCH", "/admin/reports/" + item.id, expected, { currentStatus: item.status, status });
// 신고 번호로 묶음을 찾음. 다른 데이터가 섞여 있어도 이 테스트의 신고만 확인
const find = async (id, status = "OPEN") =>
  (await api(admin, "GET", `/admin/reports?limit=50&status=${status}`, 200)).items.find((i) => i.id === id);

// 전용 학생의 신고, 댓글, 글 삭제. 중간에 멈춘 실행의 작성 제한이 남지 않도록 시작할 때도 실행
const clean = () => inTransaction(async (conn) => {
  const owners = "(SELECT id FROM accounts WHERE login_id IN (:1, :2, :3))";
  for (const sql of [`DELETE FROM community_reports WHERE author_id IN ${owners}`,
    `DELETE FROM community_comments WHERE author_id IN ${owners}`, `DELETE FROM community_posts WHERE author_id IN ${owners}`]) {
    await conn.execute(sql, LOGIN_IDS);
  }
});

before(async () => {
  await initPool();
  server = app.listen(0);
  const [{ id }] = await query(`SELECT id AS "id" FROM accounts WHERE login_id = 'demo-admin'`);
  admin = { token: signToken(id) };
  [{ id: trackId }] = await query(`SELECT MIN(id) AS "id" FROM tracks`);
  await clean();
  const users = await query(
    `SELECT id AS "id", login_id AS "loginId", display_name AS "displayName", email AS "email" FROM accounts
      WHERE login_id IN (:1, :2, :3) ORDER BY login_id`, LOGIN_IDS);
  assert.equal(users.length, LOGIN_IDS.length, "가상 학생이 없음. db:seed 필요");
  [writer, reader, other] = users.map((u) => ({ ...u, token: signToken(u.id) }));
});

after(async () => {
  server?.close();
  try {
    await clean();
  } finally {
    await closePool();
  }
});

test("본인 글, 중복, 삭제되거나 숨긴 대상, 잘못된 입력의 신고는 거부", async () => {
  const post = await write();
  const comment = await reply(post);
  await report(writer, { postId: post.id }, 403);
  await report(writer, { commentId: comment.id }, 403);
  await report(null, { postId: post.id }, 401);
  await report(admin, { postId: post.id }, 403);
  for (const [target, fields] of [[{}, {}], [{ postId: post.id, commentId: comment.id }, {}], [{ postId: post.id }, { reason: "BAD" }],
    [{ postId: post.id }, { reason: "OTHER" }], [{ postId: post.id }, { reason: "OTHER", detail: "  " }],
    [{ postId: post.id }, { detail: "가".repeat(301) }], [{ postId: post.id }, { reporterId: "1" }]]) {
    await report(reader, target, 400, fields);
  }
  await report(reader, { postId: "9999999999" }, 404);

  // 동시에 두 번 눌러도 한 건만 접수. 같은 사람의 다른 대상 신고는 허용
  const same = { method: "POST", headers: { Authorization: "Bearer " + reader.token, "Content-Type": "application/json" },
    body: JSON.stringify({ postId: post.id, reason: "SPAM" }) };
  const url = `http://localhost:${server.address().port}/api/v1/community/reports`;
  const codes = (await Promise.all([fetch(url, same), fetch(url, same)])).map((r) => r.status).sort();
  assert.deepEqual(codes, [201, 409]);
  await report(reader, { commentId: comment.id });
  await report(reader, { commentId: comment.id }, 409);

  await api(writer, "DELETE", "/community/comments/" + comment.id, 204);
  await report(other, { commentId: comment.id }, 404);
  await api(writer, "DELETE", posts + "/" + post.id, 204);
  await report(other, { postId: post.id }, 404);
});

test("신고만으로는 숨기지 않고, 같은 글의 신고는 한 건으로 묶으며 신원은 응답에 없음", async () => {
  const post = await write();
  await report(reader, { postId: post.id });
  const { id } = await report(other, { postId: post.id }, 201, { reason: "OTHER", detail: "수업과 관계없는 글" });
  await api(reader, "GET", posts + "/" + post.id, 200);

  const item = await find(id);
  assert.equal(item.reportCount, 2);
  assert.deepEqual(item.reasons, [{ reason: "ABUSE", count: 1 }, { reason: "OTHER", count: 1 }]);
  assert.deepEqual(item.details, ["수업과 관계없는 글"]);
  assert.deepEqual([item.targetType, item.title, item.content, item.isDeleted], ["POST", "신고 시험 글", "처음 내용", false]);
  assert.deepEqual(item.earlierVersions, []);
  const text = JSON.stringify(item);
  for (const secret of [writer.displayName, writer.email, writer.loginId, reader.loginId, "authorId", "reporterId"]) {
    assert.ok(!text.includes(secret), secret);
  }
});

test("신고 후 고치거나 삭제해도 신고 당시 내용을 버전별로 보여 줌", async () => {
  const post = await write();
  const path = posts + "/" + post.id;
  await report(reader, { postId: post.id });
  await api(writer, "PATCH", path, 200, { content: "두 번째 내용" });
  const { id } = await report(other, { postId: post.id });
  let item = await find(id);
  assert.equal(item.content, "두 번째 내용");
  assert.deepEqual(item.earlierVersions, [{ title: "신고 시험 글", content: "처음 내용", reportCount: 1 }]);

  await api(writer, "PATCH", path, 200, { content: "세 번째 내용" });
  await api(writer, "DELETE", path, 204);
  item = await find(id);
  assert.equal(item.isDeleted, true);
  assert.deepEqual(item.earlierVersions.map((v) => v.content), ["처음 내용", "두 번째 내용"]);
});

test("숨기면 글과 댓글이 학생에게 보이지 않고, 숨김을 해제하면 다시 표시", async () => {
  const [course] = (await api(writer, "GET", "/courses?limit=1", 200)).items;
  const post = await write(writer, { courseIds: [course.id] });
  const path = posts + "/" + post.id;
  const comment = await reply(post);
  const onComment = await find((await report(reader, { commentId: comment.id })).id);
  assert.deepEqual([onComment.targetType, onComment.postTitle, onComment.title], ["COMMENT", "신고 시험 글", null]);
  await decide(onComment, "HIDDEN");
  assert.equal((await api(reader, "GET", path, 200)).commentCount, 0);
  assert.deepEqual((await api(reader, "GET", path + "/comments", 200)).items, []);

  const onPost = await find((await report(reader, { postId: post.id })).id);
  assert.equal(onPost.author.hiddenCount, onComment.author.hiddenCount + 1);
  await decide(onPost, "HIDDEN");
  // 댓글과 글 두 건이 숨겨져 작성 제한 검사가 먼저 적용된다.
  const denied = await api(writer, "PATCH", path, 403, { courseIds: [] });
  assert.equal(denied.error.code, "COMMUNITY_RESTRICTED");
  for (const user of [reader, writer]) await api(user, "GET", path, 404);
  assert.ok(!(await api(reader, "GET", posts + "?trackId=all&limit=50", 200)).items.some((p) => p.id === post.id));
  // 이전 목록을 보던 창에서 누른 처리는 숨김을 풀지 않음
  await decide(onPost, "DISMISSED", 409);

  for (const item of [onPost, onComment]) await decide({ ...item, status: "HIDDEN" }, "DISMISSED");
  assert.deepEqual((await api(reader, "GET", path, 200)).courseTags.map((c) => c.id), [course.id]);
  assert.equal((await api(reader, "GET", path, 200)).commentCount, 1);
  assert.equal((await find(onPost.id, "DISMISSED")).status, "DISMISSED");
  assert.equal(await find(onPost.id), undefined);
});

test("문제 없음은 관리자가 본 신고까지만 처리하고 그 뒤 신고는 남김", async () => {
  const post = await write();
  const seen = await find((await report(reader, { postId: post.id })).id);
  const later = await report(other, { postId: post.id }, 201, { reason: "PRIVACY" });
  await decide(seen, "DISMISSED");
  const rest = await find(later.id);
  assert.deepEqual(rest.reasons, [{ reason: "PRIVACY", count: 1 }]);
  await decide(rest, "HIDDEN");
  assert.equal((await find(later.id, "HIDDEN")).reportCount, 2);
});

test("숨긴 횟수별 기간은 1회 경고, 2회 3일, 3회 7일, 4회부터 30일이고 1년이 지난 숨김은 세지 않음", () => {
  const day = 86400_000;
  const now = Date.parse("2027-03-01T00:00:00Z");
  const ago = (...days) => days.map((d) => new Date(now - d * day));
  const left = (...days) => {
    const { restrictedUntil } = restrictionFrom(ago(...days), now);
    return restrictedUntil && (restrictedUntil - now) / day;
  };
  assert.deepEqual([left(), left(0), left(10, 0), left(20, 10, 0), left(30, 20, 10, 0), left(40, 30, 20, 10, 0)], [null, null, 3, 7, 30, 30]);
  assert.equal(left(20, 4), null);
  assert.equal(left(-0.001), null);
  assert.equal(left(400, 0), null);
  // 뒤에 짧은 제한이 이어져도 먼저 받은 긴 제한이 끝날 때까지 유지
  assert.equal(left(364, 363, 362, 5, 0), 30);
  assert.deepEqual(restrictionFrom(ago(400, 8), now), { hiddenCount: 1, restrictedUntil: null, nextRestrictDays: 3, recentlyHidden: false });
});

test("두 번째 숨김부터 작성과 수정을 막고, 잘못 숨긴 글을 해제하면 횟수와 제한을 다시 계산", async () => {
  const kept = await write(other);
  const path = posts + "/" + kept.id;
  const hide = async () => {
    const item = await find((await report(reader, { postId: targets.shift().id })).id);
    await decide(item, "HIDDEN");
    return { ...item, status: "HIDDEN" };
  };
  const targets = [await write(other), await write(other)];
  const status = () => api(other, "GET", "/community/status", 200);
  assert.deepEqual(await status(), { restrictedUntil: null, warning: null });

  const first = await hide();
  assert.equal(first.author.hiddenCount, 0);
  assert.deepEqual(await status(), { restrictedUntil: null, warning: { nextRestrictDays: 3 } });
  await api(other, "PATCH", path, 200, { content: "경고만 받은 상태" });

  const second = await hide();
  assert.equal(second.author.hiddenCount, 1);
  const { restrictedUntil, warning } = await status();
  assert.ok(Math.abs(Date.parse(restrictedUntil) - Date.now() - 3 * 86400_000) < 60_000);
  assert.equal(warning, null);
  assert.equal((await find(second.id, "HIDDEN")).author.restrictedUntil, restrictedUntil);
  const blocked = await api(other, "POST", posts, 403, { trackId, category: "FREE", title: "제한 중", content: "제한 중" });
  assert.equal(blocked.error.code, "COMMUNITY_RESTRICTED");
  await api(other, "PATCH", path, 403, { content: "고치기" });
  await api(other, "POST", path + "/comments", 403, { content: "댓글" });
  await api(other, "GET", path, 200);
  assert.equal((await api(reader, "GET", "/community/status", 200)).restrictedUntil, null);
  await decide(second, "HIDDEN", 400);

  await decide(first, "DISMISSED");
  assert.deepEqual(await status(), { restrictedUntil: null, warning: { nextRestrictDays: 3 } });
  await api(other, "PATCH", path, 200, { content: "고치기" });
});

test("신고 관리는 관리자만 사용하고 목록은 최근 신고 순으로 이어서 조회", async () => {
  for (const [user, status] of [[null, 401], [reader, 403]]) {
    await api(user, "GET", "/admin/reports", status);
    await api(user, "PATCH", "/admin/reports/1", status, { currentStatus: "OPEN", status: "HIDDEN" });
  }
  await api(admin, "GET", "/admin/reports?status=BAD", 400);
  await decide({ id: "9999999999", status: "OPEN" }, "HIDDEN", 404);

  const ids = [];
  for (let i = 0; i < 2; i++) ids.unshift((await report(reader, { postId: (await write()).id })).id);
  const page = await api(admin, "GET", "/admin/reports?limit=1&cursor=" + (Number(ids[0]) + 1), 200);
  assert.deepEqual([page.items[0].id, page.nextCursor], [ids[0], ids[0]]);
  assert.equal((await api(admin, "GET", "/admin/reports?limit=1&cursor=" + ids[0], 200)).items[0].id, ids[1]);
});
