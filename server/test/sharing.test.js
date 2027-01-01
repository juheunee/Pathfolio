// 공개 범위, 공개 목록, 공유 상세, 통째, 카드 가져오기, 관리자 추천 지정 API 통합 테스트(db:migrate, db:seed 적용 후 실행)
// 다른 테스트 파일과 동시에 돌므로 로드맵을 만드는 계정은 demo-enrolled(작성자), demo-admin(가져오는 사람)만 사용
// demo-freshman 은 시드에서 demo-enrolled 와 수락된 친구라 열람만 확인
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { app } from "../src/app.js";
import { initPool, closePool, inTransaction, query } from "../src/db.js";

const TITLE = "공유 테스트";

let server;
let baseUrl;
let owner;
let friend;
let stranger;
let tracks;
let courseId;

async function api(token, method, path, body, headers = {}) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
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

// 이 테스트가 만든 로드맵만 삭제(시드의 공개 시연 로드맵 보존)
async function cleanUp() {
  for (const token of [owner, stranger]) {
    const { body } = await api(token, "GET", "/me/roadmaps");
    for (const r of body.items) if (r.title === TITLE) await api(token, "DELETE", `/roadmaps/${r.id}`);
  }
}

// 작성자 계정으로 로드맵을 만들고 공개 범위 지정
async function createShared(visibility, flags = {}) {
  const { body } = await api(owner, "POST", "/roadmaps", {
    title: TITLE,
    primaryTrackId: tracks[0],
    secondaryTrackId: tracks[1],
  });
  if (visibility !== "FRIENDS") {
    const r = await api(owner, "PATCH", `/roadmaps/${body.id}/visibility`, { visibility, ...flags });
    assert.equal(r.status, 200);
  }
  return body;
}

const importRoadmap = (token, sourceRoadmapId, key) =>
  api(token, "POST", "/roadmaps/imports", { sourceRoadmapId }, key ? { "Idempotency-Key": key } : {});

const importCard = (token, targetRoadmapId, body, key) =>
  api(token, "POST", `/roadmaps/${targetRoadmapId}/items/import`, body, key ? { "Idempotency-Key": key } : {});

// 가져오는 사람(demo-admin)의 빈 로드맵
const createTarget = async () =>
  (await api(stranger, "POST", "/roadmaps", { title: TITLE, primaryTrackId: tracks[0], secondaryTrackId: tracks[1] })).body;

const importCountOf = async (roadmapId) => (await api(owner, "GET", `/shared/roadmaps/${roadmapId}`)).body.importCount;

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  owner = await login("demo-enrolled");
  friend = await login("demo-freshman");
  stranger = await login("demo-admin");
  tracks = (await query(`SELECT id AS "id" FROM tracks ORDER BY id`)).map((r) => String(r.id));
  // 카드 추가는 배치 검사를 거치므로 demo-enrolled 가 이수하지 않은 과목 사용
  courseId = String((await query(`SELECT id AS "id" FROM courses WHERE code = 'V020016'`))[0].id);
  await cleanUp();
});

after(async () => {
  await cleanUp();
  server.close();
  await closePool();
});

test("공개 범위 변경: 이름, 이메일 공개는 PUBLIC에서만, 남의 로드맵은 404, 미로그인 401", async () => {
  const roadmap = await createShared("FRIENDS");
  assert.equal(roadmap.visibility, "FRIENDS");
  const path = `/roadmaps/${roadmap.id}/visibility`;

  assert.equal((await api(owner, "PATCH", path, { visibility: "PUBLIC" })).status, 400);
  assert.equal((await api(owner, "PATCH", path, { visibility: "PRIVATE", showName: true })).status, 400);
  assert.equal((await api(owner, "PATCH", path, { visibility: "SECRET" })).status, 400);
  assert.equal((await api(friend, "PATCH", path, { visibility: "PRIVATE" })).status, 404);
  assert.equal((await api(null, "PATCH", path, { visibility: "PRIVATE" })).status, 401);

  const ok = await api(owner, "PATCH", path, { visibility: "PUBLIC", showEmail: true });
  assert.deepEqual(ok.body, { id: roadmap.id, visibility: "PUBLIC", showName: false, showEmail: true });
  const detail = (await api(owner, "GET", `/roadmaps/${roadmap.id}`)).body;
  assert.deepEqual([detail.visibility, detail.showName, detail.showEmail], ["PUBLIC", false, true]);

  // PUBLIC 에서 다른 범위로 바꾸면 이름, 이메일 공개도 해제
  const back = await api(owner, "PATCH", path, { visibility: "ANONYMOUS" });
  assert.deepEqual([back.body.showName, back.body.showEmail], [false, false]);
});

test("공유 상세: PUBLIC, ANONYMOUS는 누구나, FRIENDS는 수락된 친구만, PRIVATE는 친구도 404", async () => {
  const expected = {
    PUBLIC: { friend: 200, stranger: 200 },
    ANONYMOUS: { friend: 200, stranger: 200 },
    FRIENDS: { friend: 200, stranger: 404 },
    PRIVATE: { friend: 404, stranger: 404 },
  };
  for (const [visibility, want] of Object.entries(expected)) {
    const roadmap = await createShared(visibility, visibility === "PUBLIC" ? { showName: true } : {});
    const path = `/shared/roadmaps/${roadmap.id}`;
    assert.equal((await api(friend, "GET", path)).status, want.friend, `${visibility} 친구`);
    assert.equal((await api(stranger, "GET", path)).status, want.stranger, `${visibility} 친구 아님`);
    assert.equal((await api(owner, "GET", path)).status, 200, `${visibility} 작성자`);
  }
  assert.equal((await api(friend, "GET", "/shared/roadmaps/999999")).status, 404);
});

test("공유 상세: 작성자 신원은 고른 항목만, 계정 ID와 카드 완료 메모는 응답에 없음", async () => {
  const roadmap = await createShared("PUBLIC", { showEmail: true });
  const termId = roadmap.terms[0].id;
  const item = await api(owner, "POST", `/roadmaps/${roadmap.id}/items`, { termId, kind: "COURSE", courseId });
  await api(owner, "PATCH", `/roadmaps/${roadmap.id}/items/${item.body.id}`, { isCompleted: true, resultNote: "개인 메모" });

  const shared = (await api(stranger, "GET", `/shared/roadmaps/${roadmap.id}`)).body;
  assert.deepEqual(shared.author, { type: "STUDENT", displayName: null, email: "demo-enrolled@example.com" });
  const card = shared.terms[0].items[0];
  assert.equal(card.courseCode, "V020016");
  for (const key of ["resultNote", "completedAt", "isRetake"]) assert.equal(key in card, false, key);
  for (const key of ["ownerId", "accountId", "showName", "showEmail"]) assert.equal(key in shared, false, key);

  await api(owner, "PATCH", `/roadmaps/${roadmap.id}/visibility`, { visibility: "ANONYMOUS" });
  const anonymous = (await api(stranger, "GET", `/shared/roadmaps/${roadmap.id}`)).body;
  assert.deepEqual(anonymous.author, { type: "STUDENT", displayName: null, email: null });
});

test("공개 목록: PUBLIC, ANONYMOUS만 노출, 작성자 유형 필터", async () => {
  const visible = [await createShared("PUBLIC", { showName: true }), await createShared("ANONYMOUS")];
  const hidden = [await createShared("FRIENDS"), await createShared("PRIVATE")];

  const all = (await api(friend, "GET", `/public/roadmaps?limit=50&primaryTrackId=${tracks[0]}`)).body;
  const ids = all.items.map((r) => r.id);
  for (const r of visible) assert.ok(ids.includes(r.id));
  for (const r of hidden) assert.ok(!ids.includes(r.id));
  assert.ok(all.items.every((r) => ["PUBLIC", "ANONYMOUS"].includes(r.visibility)));

  const alumni = (await api(friend, "GET", "/public/roadmaps?authorType=ALUMNI")).body.items;
  assert.ok(alumni.length > 0);
  assert.ok(alumni.every((r) => r.author.type === "ALUMNI"));
  assert.ok(alumni.some((r) => r.author.displayName === "가상 졸업생"));

  assert.equal((await api(friend, "GET", "/public/roadmaps?sort=POPULAR")).status, 400);
  assert.equal((await api(friend, "GET", "/public/roadmaps?ownerId=1")).status, 400);
  assert.equal((await api(null, "GET", "/public/roadmaps")).status, 401);
});

test("공개 목록 커서: 쪽을 넘기는 사이 새 공개 로드맵이 생겨도 겹치거나 빠지지 않음", async () => {
  for (let i = 0; i < 3; i++) await createShared("ANONYMOUS");
  const all = (await listAll(friend)).map((r) => r.id);

  const first = (await api(friend, "GET", "/public/roadmaps?limit=2")).body;
  assert.equal(first.nextCursor, first.items[1].id);
  await createShared("PUBLIC", { showName: true }); // 첫 쪽을 본 뒤 맨 앞에 새 로드맵 추가
  const rest = await listAll(friend, "", first.nextCursor);
  assert.deepEqual([...first.items, ...rest].map((r) => r.id), all);

  // 가져오기 수순은 모든 쪽을 이어 붙이면 전체 목록과 같음
  const pages = [];
  let cursor = "";
  do {
    const page = (await api(friend, "GET", `/public/roadmaps?sort=IMPORTS&limit=2${cursor && `&cursor=${cursor}`}`)).body;
    pages.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  const sorted = await listAll(friend, "&sort=IMPORTS");
  assert.deepEqual(pages.map((r) => r.id), sorted.map((r) => r.id));
  assert.match((await api(friend, "GET", "/public/roadmaps?sort=IMPORTS&limit=1")).body.nextCursor, /^\d+_\d+$/);

  assert.equal((await api(friend, "GET", "/public/roadmaps?cursor=1_2")).status, 400);
  assert.equal((await api(friend, "GET", "/public/roadmaps?sort=IMPORTS&cursor=12")).status, 400);
});

// 다른 테스트 파일이 동시에 만드는 학생, 졸업생 로드맵이 섞이지 않게 관리자 작성 로드맵으로 확인
test("공개 목록 전체 개수: 쪽과 관계없이 조건에 맞는 공개 로드맵 수", async () => {
  const path = "/public/roadmaps?authorType=ADMIN&limit=1";
  const before = (await api(friend, "GET", path)).body.totalCount;
  for (let i = 0; i < 2; i++) await recommend(stranger, (await createTarget()).id, { isRecommended: true });
  await createTarget(); // 비공개라 공개 목록에서 제외

  const first = (await api(friend, "GET", path)).body;
  assert.deepEqual([first.items.length, first.totalCount], [1, before + 2]);
  const second = (await api(friend, "GET", `${path}&cursor=${first.nextCursor}`)).body;
  assert.equal(second.totalCount, before + 2);
  assert.equal((await api(friend, "GET", "/public/roadmaps?jobId=999999")).body.totalCount, 0);
});

test("통째 가져오기: PRIVATE 복사본, 원본 변경 없음, 가져오기 수 1 증가, 같은 키 재전송은 같은 결과", async () => {
  const source = await createShared("PUBLIC", { showName: true });
  const termId = source.terms[2].id;
  const item = await api(owner, "POST", `/roadmaps/${source.id}/items`, { termId, kind: "COURSE", courseId });
  await api(owner, "PATCH", `/roadmaps/${source.id}/items/${item.body.id}`, { isCompleted: true, resultNote: "개인 메모" });
  await api(owner, "POST", `/roadmaps/${source.id}/items`, { termId, kind: "EXTERNAL", customTitle: "동아리" });
  await api(owner, "POST", `/roadmaps/${source.id}/milestones`, { yearAfterGraduation: 1, kind: "EMPLOYMENT", title: "취업" });
  const before = (await api(owner, "GET", `/roadmaps/${source.id}`)).body;

  const key = randomUUID();
  const first = await importRoadmap(stranger, source.id, key);
  assert.equal(first.status, 201);
  const copy = first.body;
  assert.deepEqual([copy.visibility, copy.isRepresentative, copy.copiedFromId], ["PRIVATE", false, source.id]);
  assert.deepEqual(
    copy.terms.map((t) => [t.planYear, t.termCode, t.items.map((i) => [i.title, i.isCompleted, i.resultNote])]),
    before.terms.map((t) => [t.planYear, t.termCode, t.items.map((i) => [i.title, false, null])]),
  );
  assert.deepEqual(
    copy.milestones.map((m) => m.title),
    before.milestones.map((m) => m.title),
  );
  assert.deepEqual((await api(owner, "GET", `/roadmaps/${source.id}`)).body, before);
  assert.equal((await api(stranger, "GET", `/shared/roadmaps/${source.id}`)).body.importCount, 1);

  const again = await importRoadmap(stranger, source.id, key);
  assert.equal(again.status, 201);
  assert.equal(again.body.id, copy.id);
  assert.equal((await api(stranger, "GET", `/shared/roadmaps/${source.id}`)).body.importCount, 1);

  // 다른 키는 새 가져오기 1건
  const other = await importRoadmap(stranger, source.id, randomUUID());
  assert.notEqual(other.body.id, copy.id);
  assert.equal((await api(stranger, "GET", `/shared/roadmaps/${source.id}`)).body.importCount, 2);

  // 같은 키를 다른 원본에 쓰면 409
  const another = await createShared("ANONYMOUS");
  const reused = await importRoadmap(stranger, another.id, key);
  assert.equal(reused.status, 409);
  assert.equal(reused.body.error.code, "STATE_CONFLICT");
});

test("통째 가져오기 거절: 키 없음 400, 내 로드맵 400, 볼 수 없는 로드맵 404", async () => {
  const shared = await createShared("PUBLIC", { showName: true });
  assert.equal((await importRoadmap(stranger, shared.id)).status, 400);
  assert.equal((await importRoadmap(owner, shared.id, randomUUID())).status, 400);
  for (const visibility of ["FRIENDS", "PRIVATE"]) {
    const hidden = await createShared(visibility);
    assert.equal((await importRoadmap(stranger, hidden.id, randomUUID())).status, 404, visibility);
  }
  assert.equal((await importRoadmap(stranger, "999999", randomUUID())).status, 404);
});

test("같은 키로 동시에 보낸 통째 가져오기는 복사본 1개, 기록 1건", async () => {
  const source = await createShared("ANONYMOUS");
  const key = randomUUID();
  const results = await Promise.all(Array.from({ length: 10 }, () => importRoadmap(stranger, source.id, key)));
  assert.ok(results.every((r) => r.status === 201));
  assert.equal(new Set(results.map((r) => r.body.id)).size, 1);
  const [row] = await query(`SELECT COUNT(*) AS "n" FROM roadmap_import_events WHERE request_key = :key`, { key });
  assert.equal(row.n, 1);
});

test("카드 가져오기: 내 학기 칸 맨 뒤에 복사, 완료 표시와 메모는 복사 안 함, 가져오기 수 1 증가, 같은 키 재전송은 같은 카드", async () => {
  const shared = await createShared("PUBLIC", { showName: true });
  const sourceTerm = shared.terms[0].id;
  const added = await api(owner, "POST", `/roadmaps/${shared.id}/items`, { termId: sourceTerm, kind: "COURSE", courseId });
  await api(owner, "PATCH", `/roadmaps/${shared.id}/items/${added.body.id}`, { isCompleted: true, resultNote: "작성자 메모" });
  const target = await createTarget();
  const [t1, t2] = target.terms;
  await api(stranger, "POST", `/roadmaps/${target.id}/items`, { termId: t1.id, kind: "EXTERNAL", customTitle: "먼저 있던 카드" });

  const key = randomUUID();
  const first = await importCard(stranger, target.id, { sourceItemId: added.body.id, termId: t1.id }, key);
  assert.equal(first.status, 201);
  assert.equal(first.body.termId, t1.id);
  assert.equal(first.body.courseId, courseId);
  assert.equal(first.body.sortOrder, 1);
  assert.equal(first.body.isCompleted, false);
  assert.equal(first.body.resultNote, null);
  assert.equal(await importCountOf(shared.id), 1);

  // 같은 키 재전송은 같은 카드, 기록 추가 없음
  const again = await importCard(stranger, target.id, { sourceItemId: added.body.id, termId: t1.id }, key);
  assert.equal(again.status, 201);
  assert.equal(again.body.id, first.body.id);
  assert.equal(await importCountOf(shared.id), 1);

  // 같은 키를 다른 학기 칸, 통째 가져오기에 쓰면 409
  assert.equal((await importCard(stranger, target.id, { sourceItemId: added.body.id, termId: t2.id }, key)).status, 409);
  assert.equal((await importRoadmap(stranger, shared.id, key)).status, 409);

  // 새 키면 같은 카드라도 새 가져오기로 집계(이미 담은 과목이면 배치 검사의 중복으로 거절)
  const external = await api(owner, "POST", `/roadmaps/${shared.id}/items`, { termId: sourceTerm, kind: "EXTERNAL", customTitle: "동아리" });
  assert.equal((await importCard(stranger, target.id, { sourceItemId: external.body.id, termId: t2.id }, randomUUID())).status, 201);
  assert.equal(await importCountOf(shared.id), 2);
  assert.equal((await importCard(stranger, target.id, { sourceItemId: added.body.id, termId: t2.id }, randomUUID())).status, 409);
  assert.equal(await importCountOf(shared.id), 2);
});

test("가져온 카드의 인정 트랙: 통째 복사본은 유지, 카드 1장은 내 로드맵 조합에 그 트랙이 있을 때만 복사", async () => {
  const shared = await createShared("PUBLIC", { showName: true });
  const added = await api(owner, "POST", `/roadmaps/${shared.id}/items`, {
    termId: shared.terms[0].id, kind: "COURSE", courseId, recognizedTrackId: tracks[1],
  });
  assert.equal(added.status, 201);

  const copy = (await importRoadmap(stranger, shared.id, randomUUID())).body;
  assert.equal(copy.terms[0].items[0].recognizedTrackId, tracks[1]);

  const importTo = async (secondaryTrackId) => {
    const target = (await api(stranger, "POST", "/roadmaps", { title: TITLE, primaryTrackId: tracks[0], secondaryTrackId })).body;
    return importCard(stranger, target.id, { sourceItemId: added.body.id, termId: target.terms[0].id }, randomUUID());
  };
  assert.equal((await importTo(tracks[1])).body.recognizedTrackId, tracks[1]);
  const other = await importTo(tracks[2]);
  assert.equal(other.status, 201);
  assert.equal(other.body.recognizedTrackId, null);
});

test("통째 가져오기: 처음 수강한 카드가 있는 과목의 재수강 카드는 빼고, 재수강 카드만 있으면 일반 카드로 복사", async () => {
  // demo-enrolled 는 알고리즘(V020010)을 C+ 로 이수해 재수강 카드 추가 가능
  const shared = await createShared("PUBLIC", { showName: true });
  const termOf = (planYear) => shared.terms.find((t) => t.planYear === planYear && t.termCode === "2").id;
  const algorithmId = String((await query(`SELECT id AS "id" FROM courses WHERE code = 'V020010'`))[0].id);
  const addRetake = (termId) =>
    api(owner, "POST", `/roadmaps/${shared.id}/items`, { termId, kind: "COURSE", courseId: algorithmId, isRetake: true });
  const copiedCards = async () => {
    const copy = await importRoadmap(stranger, shared.id, randomUUID());
    assert.equal(copy.status, 201);
    return copy.body.terms.flatMap((t) => t.items.map((i) => [t.planYear, i.courseId, i.isRetake]));
  };

  const card = await addRetake(termOf(2));
  assert.equal(card.status, 201);
  assert.deepEqual(await copiedCards(), [[2, algorithmId, false]]);

  // 이미 이수한 과목은 API 로 일반 카드를 넣을 수 없어 처음 수강한 카드로 직접 바꿈
  await inTransaction((conn) => conn.execute(`UPDATE roadmap_items SET is_retake = FALSE WHERE id = :id`, { id: Number(card.body.id) }));
  assert.equal((await addRetake(termOf(4))).status, 201);
  assert.deepEqual(await copiedCards(), [[2, algorithmId, false]]);
});

test("C+ 이하로 이수한 과목 카드는 재수강 카드로 가져오고, 이수 기록 없는 계정은 일반 카드로 가져옴", async () => {
  // 시드 졸업생 공개 로드맵의 알고리즘(V020010) 카드, demo-enrolled 는 이 과목을 C+ 로 이수
  const { item: algorithm } = await alumniCard(owner, "V020010");

  const mine = await createShared("PRIVATE");
  const retake = await importCard(owner, mine.id, { sourceItemId: algorithm.id, termId: mine.terms[0].id }, randomUUID());
  assert.equal(retake.status, 201);
  assert.equal(retake.body.isRetake, true);

  const target = await createTarget();
  const plain = await importCard(stranger, target.id, { sourceItemId: algorithm.id, termId: target.terms[0].id }, randomUUID());
  assert.equal(plain.status, 201);
  assert.equal(plain.body.isRetake, false);
});

test("카드 가져오기 거절: 키 없음 400, 내 카드 400, 볼 수 없는 카드, 남의 로드맵 404, 개설되지 않은 학기 422", async () => {
  const target = await createTarget();
  const firstTerm = target.terms.find((t) => t.planYear === 1 && t.termCode === "1").id;
  const visible = await createShared("PUBLIC", { showName: true });
  const card = (await api(owner, "POST", `/roadmaps/${visible.id}/items`, { termId: visible.terms[0].id, kind: "EXTERNAL", customTitle: "봉사" })).body;

  assert.equal((await importCard(stranger, target.id, { sourceItemId: card.id, termId: firstTerm })).status, 400);
  const own = await createShared("PUBLIC", { showName: true });
  assert.equal((await importCard(owner, own.id, { sourceItemId: card.id, termId: own.terms[0].id }, randomUUID())).status, 400);
  assert.equal((await importCard(owner, target.id, { sourceItemId: card.id, termId: firstTerm }, randomUUID())).status, 404);
  for (const visibility of ["FRIENDS", "PRIVATE"]) {
    const hidden = await createShared(visibility);
    const hiddenCard = (await api(owner, "POST", `/roadmaps/${hidden.id}/items`, { termId: hidden.terms[0].id, kind: "EXTERNAL", customTitle: "비공개" })).body;
    assert.equal((await importCard(stranger, target.id, { sourceItemId: hiddenCard.id, termId: firstTerm }, randomUUID())).status, 404, visibility);
  }
  assert.equal((await importCard(stranger, target.id, { sourceItemId: "999999", termId: firstTerm }, randomUUID())).status, 404);

  // 시드 졸업생 공개 로드맵의 고급모바일프로그래밍(2학기에만 개설)을 1학기 칸에 넣으면 422, 기록 없음
  const { roadmap: alumni, item: mobile } = await alumniCard(stranger, "V021006");
  const before = alumni.importCount;
  const blocked = await importCard(stranger, target.id, { sourceItemId: mobile.id, termId: firstTerm }, randomUUID());
  assert.equal(blocked.status, 422);
  assert.equal(blocked.body.error.code, "COURSE_NOT_OFFERED");
  assert.equal((await api(stranger, "GET", `/shared/roadmaps/${alumni.id}`)).body.importCount, before);
});

// 공개 목록 전체를 쪽을 넘겨 모음(한 번에 최대 50개라 가상 공개 로드맵이 50개를 넘으면 한 쪽으로는 다 안 나옴)
// startCursor 를 주면 그 다음부터. cursor 는 주소에 한 번만 넣음(두 번 넣으면 400)
async function listAll(token, params = "", startCursor = "") {
  const items = [];
  let cursor = startCursor;
  do {
    const page = (await api(token, "GET", `/public/roadmaps?limit=50${params}${cursor && `&cursor=${cursor}`}`)).body;
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

// 공개 목록의 졸업생 로드맵 중 그 과목 카드가 있는 첫 로드맵(목록 순서는 시드 공개 범위에 따라 바뀔 수 있음)
async function alumniCard(token, courseCode) {
  const list = (await api(token, "GET", "/public/roadmaps?authorType=ALUMNI&limit=50")).body.items;
  for (const roadmap of list) {
    const detail = (await api(token, "GET", `/shared/roadmaps/${roadmap.id}`)).body;
    const item = detail.terms.flatMap((t) => t.items).find((i) => i.courseCode === courseCode);
    if (item) return { roadmap, item };
  }
  throw new Error(`공개 졸업생 로드맵에 ${courseCode} 카드가 없음. db:seed 필요`);
}

const recommend = (token, id, body) => api(token, "PATCH", `/admin/roadmaps/${id}`, body);

test("관리자 로드맵 API: 토큰 없음 401, 학생 403, 형식 오류 400, 없는 로드맵 404", async () => {
  assert.equal((await api(null, "GET", "/admin/roadmaps")).status, 401);
  assert.equal((await api(friend, "GET", "/admin/roadmaps")).status, 403);
  const roadmap = await createShared("PUBLIC", { showName: true });
  assert.equal((await recommend(owner, roadmap.id, { isRecommended: true })).status, 403);
  assert.equal((await recommend(stranger, roadmap.id, { recommendationNote: "이유만" })).status, 400);
  assert.equal((await recommend(stranger, roadmap.id, { isRecommended: true, recommendationNote: "가".repeat(1001) })).status, 400);
  assert.equal((await recommend(stranger, 999999999, { isRecommended: true })).status, 404);
  assert.equal((await api(stranger, "GET", "/admin/roadmaps?recommended=yes")).status, 400);
});

test("관리자 목록: 본인이 작성한 로드맵은 비공개도 보이고, 다른 사람 것은 공개된 로드맵만 작성자 신원 규칙대로 보임", async () => {
  const total = async () => (await api(stranger, "GET", "/admin/roadmaps?authorType=ADMIN&limit=1")).body.totalCount;
  const before = await total();
  const mine = await createTarget();
  const anonymous = await createShared("ANONYMOUS");
  const hidden = [await createShared("FRIENDS"), await createShared("PRIVATE")];

  const { items } = (await api(stranger, "GET", `/admin/roadmaps?limit=50&primaryTrackId=${tracks[0]}`)).body;
  const find = (id) => items.find((r) => r.id === id);
  assert.deepEqual([find(mine.id).isMine, find(mine.id).author.type, find(mine.id).visibility], [true, "ADMIN", "PRIVATE"]);
  assert.equal(find(anonymous.id).isMine, false);
  assert.deepEqual(find(anonymous.id).author, { type: "STUDENT", displayName: null, email: null });
  assert.equal("ownerId" in find(anonymous.id), false);
  for (const r of hidden) assert.equal(find(r.id), undefined);
  assert.equal(await total(), before + 1, "전체 개수에 본인이 작성한 비공개 로드맵도 포함");
});

test("추천 지정: 공개 로드맵만 가능, 학생 추천 목록에 이유와 함께 표시, 수정 시각 유지, 해제하면 이유도 삭제", async () => {
  for (const visibility of ["FRIENDS", "PRIVATE"]) {
    const r = await recommend(stranger, (await createShared(visibility)).id, { isRecommended: true });
    assert.deepEqual([r.status, r.body.error.code], [422, "ROADMAP_NOT_PUBLIC"], visibility);
  }

  const roadmap = await createShared("PUBLIC", { showName: true });
  const before = (await api(owner, "GET", `/roadmaps/${roadmap.id}`)).body.updatedAt;
  const saved = await recommend(stranger, roadmap.id, { isRecommended: true, recommendationNote: "  학기 배치가 고름 " });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.body.isRecommended, saved.body.recommendationNote, saved.body.updatedAt], [true, "학기 배치가 고름", before]);

  const recommended = async (value = "true") =>
    (await api(friend, "GET", `/public/roadmaps?limit=50&recommended=${value}`)).body.items;
  const listed = (await recommended()).find((r) => r.id === roadmap.id);
  assert.deepEqual([listed.recommendationNote, listed.author.type], ["학기 배치가 고름", "STUDENT"]);
  assert.ok((await recommended()).every((r) => r.isRecommended));
  assert.equal((await recommended("false")).some((r) => r.id === roadmap.id), false);

  // 추천순: 추천이 먼저, 각각 최신순. 추천과 일반의 경계를 넘겨도 쪽이 이어짐
  const newer = await createShared("ANONYMOUS");
  const all = await listAll(friend);
  const expected = [...all.filter((r) => r.isRecommended), ...all.filter((r) => !r.isRecommended)].map((r) => r.id);
  assert.ok(expected.indexOf(roadmap.id) < expected.indexOf(newer.id));
  const pages = [];
  let cursor = "";
  do {
    const page = (await api(friend, "GET", `/public/roadmaps?sort=RECOMMENDED&limit=1${cursor && `&cursor=${cursor}`}`)).body;
    pages.push(...page.items.map((r) => r.id));
    cursor = page.nextCursor;
  } while (cursor && pages.length < expected.length);
  assert.deepEqual(pages, expected);
  assert.equal((await api(friend, "GET", "/public/roadmaps?sort=RECOMMENDED&cursor=12")).status, 400);

  // 학생 로드맵은 추천을 해제해도 공개 범위 유지
  await recommend(stranger, newer.id, { isRecommended: true });
  assert.equal((await recommend(stranger, newer.id, { isRecommended: false })).body.visibility, "ANONYMOUS");

  // 작성자가 공개 범위를 좁히면 추천 목록에서 빠지고, 관리자는 해제만 가능
  await api(owner, "PATCH", `/roadmaps/${roadmap.id}/visibility`, { visibility: "PRIVATE" });
  assert.equal((await recommended()).some((r) => r.id === roadmap.id), false);
  const cleared = await recommend(stranger, roadmap.id, { isRecommended: false, recommendationNote: "남지 않는 이유" });
  assert.deepEqual([cleared.status, cleared.body.isRecommended, cleared.body.recommendationNote], [200, false, null]);
});

test("관리자 로드맵은 비공개로 시작하고 추천하면 전체 공개, 해제하면 다시 비공개, 공개 범위를 직접 바꿀 수 없음", async () => {
  const roadmap = await createTarget();
  assert.equal(roadmap.visibility, "PRIVATE");
  assert.equal((await api(owner, "GET", `/shared/roadmaps/${roadmap.id}`)).status, 404);
  assert.equal((await api(stranger, "PATCH", `/roadmaps/${roadmap.id}/visibility`, { visibility: "PUBLIC", showName: true })).status, 403);

  const saved = (await recommend(stranger, roadmap.id, { isRecommended: true, recommendationNote: "기초부터 차례로" })).body;
  assert.deepEqual([saved.visibility, saved.isRecommended, saved.author.email], ["PUBLIC", true, null]);
  assert.equal((await api(owner, "GET", `/shared/roadmaps/${roadmap.id}`)).status, 200);
  const detail = (await api(stranger, "GET", `/roadmaps/${roadmap.id}`)).body;
  assert.deepEqual([detail.isRecommended, detail.recommendationNote], [true, "기초부터 차례로"]);
  const cleared = (await recommend(stranger, roadmap.id, { isRecommended: false })).body;
  assert.deepEqual([cleared.visibility, cleared.isRecommended], ["PRIVATE", false]);
  assert.equal((await api(owner, "GET", `/shared/roadmaps/${roadmap.id}`)).status, 404);
});

test("관리자가 작성한 로드맵: 과목 카드 추가, 추천까지 이어지고 학생이 가져오면 추천 표시는 복사되지 않음", async () => {
  const roadmap = await createTarget();
  const card = await api(stranger, "POST", `/roadmaps/${roadmap.id}/items`, { termId: roadmap.terms[0].id, kind: "COURSE", courseId });
  assert.equal(card.status, 201);
  assert.equal((await recommend(stranger, roadmap.id, { isRecommended: true })).status, 200);

  const listed = (await api(owner, "GET", "/public/roadmaps?recommended=true&authorType=ADMIN&limit=50")).body.items;
  assert.ok(listed.some((r) => r.id === roadmap.id));
  const copy = await importRoadmap(owner, roadmap.id, randomUUID());
  assert.equal(copy.status, 201);
  assert.equal((await api(owner, "GET", `/shared/roadmaps/${copy.body.id}`)).body.isRecommended, false);
});

test("시드에서 지정한 추천 로드맵 3개가 추천 이유, 5년 차 목표와 함께 공개 목록에 나옴", async () => {
  const { status, body } = await api(friend, "GET", "/public/roadmaps?recommended=true&authorType=ALUMNI&limit=50");
  assert.equal(status, 200);
  const seeded = body.items.filter((r) => r.recommendationNote);
  assert.ok(seeded.length >= 3, String(seeded.length));
  for (const r of seeded.slice(0, 3)) {
    const { milestones } = (await api(friend, "GET", `/shared/roadmaps/${r.id}`)).body;
    assert.ok(milestones.some((m) => m.yearAfterGraduation === 5), r.title);
  }
});
