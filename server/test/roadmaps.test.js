// 로드맵, 대표, 학기 칸, 카드, 마일스톤 API 통합 테스트(db:migrate, db:seed 적용 후 실행)
// auth.test.js 와 동시에 돌므로 demo-freshman(작성자), demo-alumni(다른 계정)만 사용
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, query } from "../src/db.js";

let server;
let baseUrl;
let me;
let other;
let tracks;
let courses;

async function api(token, method, path, body) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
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

// 계정의 로드맵 삭제. title 을 주면 그 제목만 삭제(demo-alumni 의 시드 공개 로드맵 보존)
async function deleteAllRoadmaps(token, title) {
  const { body } = await api(token, "GET", "/me/roadmaps");
  for (const r of body.items) if (!title || r.title === title) await api(token, "DELETE", `/roadmaps/${r.id}`);
}

const createRoadmap = (token, title = "테스트 로드맵") =>
  api(token, "POST", "/roadmaps", { title, primaryTrackId: tracks[0], secondaryTrackId: tracks[1] });

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  me = await login("demo-freshman");
  other = await login("demo-alumni");
  tracks = (await query(`SELECT id AS "id" FROM tracks ORDER BY id`)).map((r) => String(r.id));
  courses = (await query(`SELECT id AS "id" FROM courses WHERE code IN ('CTE0001', 'CTE0002') ORDER BY code`)).map(
    (r) => String(r.id),
  );
  await deleteAllRoadmaps(me);
  await deleteAllRoadmaps(other, "테스트 로드맵");
});

after(async () => {
  await deleteAllRoadmaps(me);
  await deleteAllRoadmaps(other, "테스트 로드맵");
  server.close();
  await closePool();
});

test("새 로드맵은 정규학기 칸 8개와 FRIENDS 공개로 만들어지고 첫 로드맵만 대표", async () => {
  const first = await createRoadmap(me, "첫 로드맵");
  assert.equal(first.status, 201);
  assert.equal(first.body.visibility, "FRIENDS");
  assert.equal(first.body.isRepresentative, true);
  assert.deepEqual(
    first.body.terms.map((t) => `${t.planYear}-${t.termCode}`),
    ["1-1", "1-2", "2-1", "2-2", "3-1", "3-2", "4-1", "4-2"],
  );

  const second = await createRoadmap(me, "두 번째");
  assert.equal(second.body.isRepresentative, false);

  const list = await api(me, "GET", "/me/roadmaps");
  assert.deepEqual(
    list.body.items.map((r) => [r.title, r.isRepresentative]),
    [["첫 로드맵", true], ["두 번째", false]],
  );
  assert.equal(list.body.nextCursor, null);
  await deleteAllRoadmaps(me);
});

test("1트랙과 2트랙이 같거나 없는 트랙이면 400 INVALID_REQUEST", async () => {
  const same = await api(me, "POST", "/roadmaps", { title: "x", primaryTrackId: tracks[0], secondaryTrackId: tracks[0] });
  assert.equal(same.status, 400);
  assert.equal(same.body.error.details[0].field, "secondaryTrackId");

  const missing = await api(me, "POST", "/roadmaps", { title: "x", primaryTrackId: tracks[0], secondaryTrackId: "999999" });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error.details[0].field, "secondaryTrackId");
});

test("다른 계정의 로드맵은 조회, 수정, 삭제, 카드 추가 모두 404", async () => {
  const { body: roadmap } = await createRoadmap(me);
  const id = roadmap.id;
  for (const [method, path, body] of [
    ["GET", `/roadmaps/${id}`],
    ["PATCH", `/roadmaps/${id}`, { title: "남의 것" }],
    ["DELETE", `/roadmaps/${id}`],
    ["PUT", `/roadmaps/${id}/representative`],
    ["POST", `/roadmaps/${id}/items`, { termId: roadmap.terms[0].id, kind: "EXTERNAL", customTitle: "x" }],
  ]) {
    const res = await api(other, method, path, body);
    assert.equal(res.status, 404, `${method} ${path}`);
  }
  assert.equal((await api(me, "GET", `/roadmaps/${id}`)).body.title, "테스트 로드맵");
  await deleteAllRoadmaps(me);
});

test("대표를 바꾸면 계정당 대표는 하나, 대표를 지우면 대표 없음", async () => {
  const { body: a } = await createRoadmap(me, "A");
  const { body: b } = await createRoadmap(me, "B");
  const res = await api(me, "PUT", `/roadmaps/${b.id}/representative`);
  assert.deepEqual(res.body, { representativeRoadmapId: b.id });

  let items = (await api(me, "GET", "/me/roadmaps")).body.items;
  assert.deepEqual(items.filter((r) => r.isRepresentative).map((r) => r.id), [b.id]);

  await api(me, "DELETE", `/roadmaps/${b.id}`);
  items = (await api(me, "GET", "/me/roadmaps")).body.items;
  assert.deepEqual(items.map((r) => [r.id, r.isRepresentative]), [[a.id, false]]);
  await deleteAllRoadmaps(me);
});

test("로드맵 수정은 보낸 칸만 바꾸고 빈 본문은 400", async () => {
  const { body: roadmap } = await createRoadmap(me);
  const res = await api(me, "PATCH", `/roadmaps/${roadmap.id}`, { title: "바뀐 제목", secondaryTrackId: tracks[2] });
  assert.equal(res.body.title, "바뀐 제목");
  assert.equal(res.body.primaryTrack.id, tracks[0]);
  assert.equal(res.body.secondaryTrack.id, tracks[2]);

  const same = await api(me, "PATCH", `/roadmaps/${roadmap.id}`, { primaryTrackId: tracks[2] });
  assert.equal(same.status, 400);
  assert.equal((await api(me, "PATCH", `/roadmaps/${roadmap.id}`, {})).status, 400);
  await deleteAllRoadmaps(me);
});

test("선택 학기 칸은 추가, 중복 409, 정규 칸과 카드 있는 칸 삭제 409, 빈 칸 삭제 204", async () => {
  const { body: roadmap } = await createRoadmap(me);
  const base = `/roadmaps/${roadmap.id}/terms`;
  const summer = await api(me, "POST", base, { planYear: 1, termCode: "SUMMER" });
  assert.equal(summer.status, 201);
  assert.equal((await api(me, "POST", base, { planYear: 1, termCode: "SUMMER" })).body.error.code, "ALREADY_EXISTS");
  assert.equal((await api(me, "POST", base, { planYear: 1, termCode: "1" })).status, 400);

  const regular = await api(me, "DELETE", `${base}/${roadmap.terms[0].id}`);
  assert.equal(regular.status, 409);
  assert.equal(regular.body.error.code, "STATE_CONFLICT");

  await api(me, "POST", `/roadmaps/${roadmap.id}/items`, { termId: summer.body.id, kind: "EXTERNAL", customTitle: "인턴" });
  assert.equal((await api(me, "DELETE", `${base}/${summer.body.id}`)).status, 409);

  const winter = await api(me, "POST", base, { planYear: 2, termCode: "WINTER" });
  assert.equal((await api(me, "DELETE", `${base}/${winter.body.id}`)).status, 204);

  const detail = (await api(me, "GET", `/roadmaps/${roadmap.id}`)).body;
  assert.deepEqual(
    detail.terms.slice(0, 3).map((t) => `${t.planYear}-${t.termCode}`),
    ["1-1", "1-SUMMER", "1-2"],
  );
  await deleteAllRoadmaps(me);
});

test("카드는 종류에 맞는 대상만 받고 저장 후 재조회해도 같음", async () => {
  const { body: roadmap } = await createRoadmap(me);
  const { body: otherRoadmap } = await createRoadmap(other);
  const path = `/roadmaps/${roadmap.id}/items`;
  const termId = roadmap.terms[0].id;

  // demo-freshman 은 CTE0001 을 이미 이수(B+)해 배치 검사(plan-check)에 막히므로 듣지 않은 CTE0002 로 확인
  const course = await api(me, "POST", path, { termId, kind: "COURSE", courseId: courses[1], isRetake: false });
  assert.equal(course.status, 201);
  assert.equal(course.body.courseCode, "CTE0002");
  assert.equal(course.body.title, "웹프로그래밍기초");

  const mixed = await api(me, "POST", path, { termId, kind: "EXTERNAL", customTitle: "x", courseId: courses[0] });
  assert.equal(mixed.status, 400);
  const otherTerm = await api(me, "POST", path, { termId: otherRoadmap.terms[0].id, kind: "EXTERNAL", customTitle: "x" });
  assert.equal(otherTerm.body.error.details[0].field, "termId");
  const missingCourse = await api(me, "POST", path, { termId, kind: "COURSE", courseId: "999999" });
  assert.equal(missingCourse.body.error.details[0].field, "courseId");

  const detail = (await api(me, "GET", `/roadmaps/${roadmap.id}`)).body;
  assert.deepEqual(detail.terms[0].items, [course.body]);
  await deleteAllRoadmaps(me);
  await deleteAllRoadmaps(other, "테스트 로드맵");
});

test("카드 이동과 삭제 뒤 칸별 순서가 0부터 이어지고 완료 표시는 시각과 함께 저장", async () => {
  const { body: roadmap } = await createRoadmap(me);
  const path = `/roadmaps/${roadmap.id}/items`;
  const [t1, t2] = roadmap.terms;
  const add = async (termId, customTitle) =>
    (await api(me, "POST", path, { termId, kind: "EXTERNAL", customTitle })).body.id;
  const a = await add(t1.id, "A");
  const b = await add(t1.id, "B");
  const c = await add(t1.id, "C");
  const d = await add(t2.id, "D");

  // B 를 2학기 칸 맨 앞으로, C 를 1학기 칸 맨 앞으로
  await api(me, "PATCH", `${path}/${b}`, { termId: t2.id, sortOrder: 0 });
  await api(me, "PATCH", `${path}/${c}`, { sortOrder: 0 });
  await api(me, "DELETE", `${path}/${a}`);

  const order = async () =>
    (await api(me, "GET", `/roadmaps/${roadmap.id}`)).body.terms
      .slice(0, 2)
      .map((t) => t.items.map((i) => `${i.title}${i.sortOrder}`));
  assert.deepEqual(await order(), [["C0"], ["B0", "D1"]]);

  const done = await api(me, "PATCH", `${path}/${d}`, { isCompleted: true, resultNote: "합격" });
  assert.equal(done.body.isCompleted, true);
  assert.ok(done.body.completedAt);
  assert.equal(done.body.resultNote, "합격");
  const undone = await api(me, "PATCH", `${path}/${d}`, { isCompleted: false });
  assert.equal(undone.body.completedAt, null);
  assert.equal(undone.body.resultNote, "합격");

  assert.equal((await api(me, "PATCH", `${path}/${d}`, { completedAt: "2026-12-01T00:00:00Z" })).status, 400);
  assert.equal((await api(me, "DELETE", `${path}/${a}`)).status, 404);
  await deleteAllRoadmaps(me);
});

test("마일스톤은 1~5년만 받고 추가, 수정, 삭제 후 재조회에 반영", async () => {
  const { body: roadmap } = await createRoadmap(me);
  const path = `/roadmaps/${roadmap.id}/milestones`;
  assert.equal((await api(me, "POST", path, { yearAfterGraduation: 6, kind: "OTHER", title: "x" })).status, 400);

  const m = await api(me, "POST", path, { yearAfterGraduation: 1, kind: "CERTIFICATE", title: "정보처리기사" });
  assert.equal(m.status, 201);
  assert.equal(m.body.sortOrder, 0);
  const updated = await api(me, "PATCH", `${path}/${m.body.id}`, { memo: "필기 3월", yearAfterGraduation: 2 });
  assert.equal(updated.body.memo, "필기 3월");
  assert.equal(updated.body.title, "정보처리기사");

  assert.deepEqual((await api(me, "GET", `/roadmaps/${roadmap.id}`)).body.milestones, [updated.body]);
  assert.equal((await api(me, "DELETE", `${path}/${m.body.id}`)).status, 204);
  assert.equal((await api(me, "DELETE", `${path}/${m.body.id}`)).status, 404);
  await deleteAllRoadmaps(me);
});
