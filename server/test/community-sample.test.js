import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, query } from "../src/db.js";

let server, base, freshman, admin;

async function request(path, token, body) {
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : { Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200, path);
  return res.json();
}

const login = async loginId => (await request("/auth/login", null, { loginId, password: process.env.DEMO_PASSWORD })).accessToken;

before(async () => {
  await initPool();
  server = app.listen(0);
  base = `http://localhost:${server.address().port}/api/v1`;
  freshman = await login("demo-freshman");
  admin = await login("demo-admin");
});

after(async () => {
  server?.close();
  await closePool();
});

test("기본 커뮤니티 시드의 게시판, 댓글, 과목 연결과 작성자 트랙이 일치한다", async () => {
  const tracks = await query(`
    SELECT t.code, COUNT(p.id) AS n FROM tracks t LEFT JOIN community_posts p
      ON p.track_id = t.id AND p.fixture_key LIKE 'DEMO-%' AND p.hidden_at IS NULL
    GROUP BY t.code`);
  assert.equal(tracks.length, 10);
  for (const { CODE, N } of tracks) assert.ok(N >= (["MOBILE", "WEB"].includes(CODE) ? 5 : 2), CODE);
  assert.deepEqual(await query(`
    SELECT p.id FROM community_posts p JOIN accounts a ON a.id = p.author_id
     WHERE p.fixture_key LIKE 'DEMO-%' AND (a.actual_primary_track_id IS NULL OR a.actual_primary_track_id <> p.track_id
       OR a.login_id LIKE 'demo-%' OR a.status <> 'ACTIVE')`), []);
  const [totals] = await query(`
    SELECT COUNT(DISTINCT p.id) AS posts, COUNT(DISTINCT pc.post_id) AS tagged, COUNT(pc.course_id) AS tags
      FROM community_posts p LEFT JOIN community_post_courses pc ON pc.post_id = p.id
     WHERE p.fixture_key LIKE 'DEMO-%'`);
  assert.deepEqual(totals, { POSTS: 39, TAGGED: 20, TAGS: 28 });
  // 목록이 한꺼번에 올린 글처럼 보이지 않도록 서로 다른 날과 시각에 작성되고, 고친 글로 표시되지 않아야 함
  const [times] = await query(`
    SELECT COUNT(DISTINCT created_at) AS moments, COUNT(DISTINCT TRUNC(CAST(created_at AS DATE))) AS days,
           COUNT(CASE WHEN created_at > SYSTIMESTAMP OR updated_at <> created_at THEN 1 END) AS wrong
      FROM community_posts WHERE fixture_key LIKE 'DEMO-%'`);
  assert.equal(times.MOMENTS, 39);
  assert.ok(times.DAYS > 20);
  assert.equal(times.WRONG, 0);
  const replies = await query(`
    SELECT c.id FROM community_comments c JOIN community_posts p ON p.id = c.post_id
     WHERE c.fixture_key LIKE 'DEMO-%' AND p.fixture_key LIKE 'DEMO-%'
       AND c.author_id <> p.author_id AND c.created_at >= p.created_at`);
  assert.equal(replies.length, 35);
  assert.deepEqual(await query(`
    SELECT p.id FROM community_posts p JOIN community_post_courses pc ON pc.post_id = p.id
     WHERE p.fixture_key LIKE 'DEMO-%' GROUP BY p.id
    HAVING COUNT(*) > 5 OR COUNT(DISTINCT course_id) <> COUNT(*) OR MIN(sort_order) <> 0 OR MAX(sort_order) <> COUNT(*) - 1`), []);
  for (const [keyword, expected] of [
    ["앱을 처음 만든다면", ["V020002", "V021004"]],
    ["캡스톤 알림 기능", ["V020018", "V021008"]],
    ["백엔드 면접에서", ["V020012", "V024005"]],
  ]) {
    const { items } = await request("/community/posts?trackId=all&query=" + encodeURIComponent(keyword), freshman);
    const item = items.find(p => p.title.includes(keyword));
    assert.deepEqual(item.courseTags.map(c => c.code), expected);
    assert.deepEqual(item.author, { displayName: "익명", affiliation: item.track.name });
    assert.ok(item.commentCount > 0);
  }
});

test("신고 원문과 처리 이력, 자동 숨김 및 소명 상태가 관리자와 학생 화면에 맞게 반영된다", async () => {
  const rows = await query(`
    SELECT r.status, r.author_id, r.reporter_id, p.title, r.comment_id
      FROM community_reports r LEFT JOIN community_comments c ON c.id = r.comment_id
      JOIN community_posts p ON p.id = NVL(r.post_id, c.post_id)
      JOIN accounts a ON a.id = r.reporter_id
      LEFT JOIN community_hides h ON (h.post_id = r.post_id OR h.comment_id = r.comment_id)
     WHERE p.fixture_key LIKE 'DEMO-%' AND a.login_id NOT LIKE 'demo-%' AND a.status = 'ACTIVE'
       AND r.author_id = NVL(c.author_id, p.author_id) AND r.reporter_id <> r.author_id
       AND r.created_at >= NVL(c.created_at, p.created_at)
       AND ((c.id IS NULL AND r.reported_title = p.title) OR (c.id IS NOT NULL AND r.reported_title IS NULL))
       AND DBMS_LOB.COMPARE(r.reported_content, CASE WHEN c.id IS NULL THEN p.content ELSE TO_CLOB(c.content) END) = 0
       AND ((r.status = 'OPEN' AND r.resolved_at IS NULL) OR r.resolved_at >= r.created_at)
       AND ((r.status IN ('OPEN','DISMISSED') AND h.id IS NULL AND p.hidden_at IS NULL)
         OR (h.author_id = r.author_id AND p.hidden_at IS NOT NULL AND h.hidden_at >= r.created_at
             AND h.released_at IS NULL AND (r.status = 'HIDDEN' OR h.appealed_at >= h.hidden_at)))`);
  assert.equal(rows.length, 13);
  const autoReports = rows.filter(r => r.TITLE === "[오늘만] 헬스장 3개월 등록 반값");
  assert.equal(new Set(autoReports.map(r => r.REPORTER_ID)).size, 5);
  const reports = async status => {
    const { items } = await request("/admin/reports?limit=50&status=" + status, admin);
    return items.filter(item => rows.some(row => row.TITLE === item.postTitle));
  };
  // 게시글은 신고 4건이라 한 명이 더 신고하면 자동으로 숨겨짐
  assert.deepEqual((await reports("OPEN")).map(i => [i.targetType, i.reportCount]), [["POST", 4], ["COMMENT", 1]]);
  const hidden = await reports("HIDDEN");
  assert.equal(hidden.length, 2);
  assert.equal(hidden.find(i => i.hide.isAuto).reportCount, 5);
  assert.equal(hidden.find(i => !i.hide.isAuto).reportCount, 1);
  const appeals = await reports("APPEALED");
  assert.equal(appeals.length, 1);
  assert.ok(appeals[0].hide.appeal);
  const dismissed = await reports("DISMISSED");
  assert.equal(dismissed.length, 1);
  const [kept] = dismissed;
  for (const item of [...hidden, ...appeals, kept]) {
    const { items } = await request("/community/posts?trackId=all&query=" + encodeURIComponent(item.postTitle), freshman);
    assert.equal(items.some(p => p.title === item.postTitle), item === kept);
  }
});

test("대표 계정에 신고 사용량, 숨김이나 작성 제한을 미리 부과하지 않는다", async () => {
  for (const token of [freshman, await login("demo-enrolled"), await login("demo-alumni")]) {
    const status = await request("/community/status", token);
    assert.equal(status.restrictedUntil, null);
    assert.deepEqual(status.hides, []);
  }
  assert.deepEqual(await query(`
    SELECT r.id FROM community_reports r JOIN accounts a ON a.id = r.reporter_id
      LEFT JOIN community_comments c ON c.id = r.comment_id JOIN community_posts p ON p.id = NVL(r.post_id, c.post_id)
     WHERE p.fixture_key LIKE 'DEMO-%' AND a.login_id LIKE 'demo-%'`), []);
});
