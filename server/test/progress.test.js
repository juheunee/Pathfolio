// 진행률, 졸업 시뮬레이션, 본인 이수 원장 조회 통합 테스트(db:migrate, db:seed 적용 후 실행)
// demo-enrolled 시드 기록: 모바일 9학점(전기 3·전필 3·전선 3), 웹공학 9학점(같음), 교양필수 2, 선택필수교양 3 = 23학점
// 다른 테스트와 동시에 돌므로 이 파일이 만든 로드맵만 지움(demo-enrolled 의 시드 공개 로드맵은 그대로 둠)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, query } from "../src/db.js";

let server;
let baseUrl;
let enrolled;
let freshman;
const created = [];
const track = {};
const course = {};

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
async function newRoadmap(primary, secondary) {
  const { status, body } = await api(enrolled, "POST", "/roadmaps", {
    title: "진행률 테스트",
    primaryTrackId: track[primary],
    secondaryTrackId: track[secondary],
  });
  assert.equal(status, 201);
  created.push(body.id);
  return body;
}
const req = (body, key) => body.requirements.find((r) => r.key === key);

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  enrolled = await login("demo-enrolled");
  freshman = await login("demo-freshman");
  for (const r of await query(`SELECT code AS "code", id AS "id" FROM tracks`)) track[r.code] = String(r.id);
  for (const r of await query(`SELECT code AS "code", id AS "id" FROM courses`)) course[r.code] = String(r.id);
});

after(async () => {
  for (const id of created) await api(enrolled, "DELETE", `/roadmaps/${id}`);
  server.close();
  await closePool();
});

test("본인 교과 이수 원장: 기록 그대로와 과목별 상태", async () => {
  const { status, body } = await api(enrolled, "GET", "/me/academic-records");
  assert.equal(status, 200);
  assert.equal(body.items.length, 8);
  const alg = body.items.find((i) => i.course.code === "V020010");
  assert.equal(alg.gradeLetter, "C+");
  assert.equal(alg.recognizedTrack.name, "모바일소프트웨어트랙");
  assert.equal(body.courses.find((c) => c.code === "V020010").status, "EARNED");
  assert.equal(typeof body.courses[0].courseId, "string");
});

test("본인 비교과 원장: 학기당 200pt 상한과 이월을 적용한 인정 포인트", async () => {
  const { body } = await api(enrolled, "GET", "/me/extracurricular-records");
  assert.equal(body.items.length, 5);
  // 120 + 200(250, 50 이월) + 140(90+50) + 140 + 100
  assert.equal(body.recognized.raw, 700);
  assert.equal(body.recognized.recognized, 700);
  // 3학년 2학기(6학기차): 6·7학기 200 + 8학기 400
  assert.deepEqual(body.recognized.guide, { remainingPoints: 100, remainingTerms: 3, maxAchievable: 800, achievable: true });
});

test("진행률: 실제 취득과 계획을 나누고, 두 트랙 모두 인정되는 계획 과목은 더 모자란 트랙(동률이면 1트랙)에 배정", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const term = roadmap.terms.find((t) => t.planYear === 3 && t.termCode === "1").id;
  const add = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, { termId: term, kind: "COURSE", courseId: course.V020016 });
  assert.equal(add.status, 201);
  await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, { termId: term, kind: "EXTERNAL", customTitle: "정보처리기사" });

  const { status, body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/progress`);
  assert.equal(status, 200);
  assert.equal(body.earnedCredits, 23);
  assert.equal(body.inProgressCredits, 0);
  assert.equal(body.plannedCredits, 3);
  assert.equal(body.requiredCredits, 130);
  const mobileElective = body.creditsByCategory.find((c) => c.key === `TRACK_MAJOR_ELECTIVE:${track.MOBILE}`);
  assert.deepEqual([mobileElective.actual, mobileElective.withPlan, mobileElective.trackId], [3, 6, track.MOBILE]);
  assert.equal(body.creditsByCategory.find((c) => c.key === `TRACK_TOTAL:${track.WEB}`).actual, 9);
  assert.equal(body.extracurricular.recognized, 700);
  assert.equal(body.pointGuide.achievable, true);
  assert.deepEqual(body.roadmapCompletion, { totalItems: 2, completedItems: 0, rate: 0 });
  assert.equal(body.basis.admissionYear, 2024);
  assert.equal(body.notice, "학교 공식 판정 아님");
});

test("졸업 시뮬레이션: 실제 교양 과목만으로 교양 31학점과 4개 영역을 채울 수 있음", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  // 이미 취득: 영어 독해/작문(필수 2), 사건으로 본 역사(인문학 3). 나머지를 1~4학년에 나눠 계획
  const plan = [
    [1, "1", "GEN0926"], [1, "2", "GEN0925"], [1, "2", "REQ0421"], [1, "2", "GEN0924"], // 필수 11
    [2, "2", "GEN0761"], [2, "2", "GEN0772"], [3, "2", "GEN0658"], [3, "2", "GEN0726"], // 사회과학, 과학기술, 예술, 융합 12
    [4, "2", "GEN0636"], // 일반교양 3
  ];
  for (const [year, term, code] of plan) {
    const termId = roadmap.terms.find((t) => t.planYear === year && t.termCode === term).id;
    assert.equal((await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, { termId, kind: "COURSE", courseId: course[code] })).status, 201, code);
  }
  const { body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`);
  for (const [key, actual, withPlan] of [
    ["LIBERAL_CREDITS", 5, 31], ["LIBERAL_REQUIRED", 2, 13], ["LIBERAL_DISTRIBUTION", 3, 15], ["LIBERAL_AREAS", 1, 5],
  ]) {
    const r = req(body, key);
    assert.deepEqual([r.actual, r.withPlan, r.metWithPlan], [actual, withPlan, true], key);
  }
});

test("졸업 시뮬레이션: 부족한 요건과 아직 넣지 않은 전필 과목, 학교 공식 판정 아님", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const { status, body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`);
  assert.equal(status, 200);
  assert.equal(body.eligibleActual, false);
  assert.equal(body.eligibleWithPlan, false);
  assert.equal(body.actual.totalCredits, 23);
  assert.equal(body.missingCredits.find((m) => m.key === "TOTAL_CREDITS").shortBy, 107);
  const webMissing = body.missingCourses.filter((c) => c.trackId === track.WEB).map((c) => c.code).sort();
  assert.deepEqual(webMissing, ["V020026", "V024004", "V024005", "V024006", "V024008", "V024009"]); // V024003 은 이미 이수
  assert.equal(req(body, `TRACK_MAJOR_REQUIRED:${track.MOBILE}`).actual, 3);
  assert.equal(body.notice, "학교 공식 판정 아님");
});

test("트랙 조합이 다른 로드맵: 조합에 없는 웹공학 학점은 일반선택으로 바뀌고 BA 는 0학점", async () => {
  const roadmap = await newRoadmap("MOBILE", "BA");
  const { body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`);
  assert.equal(body.actual.totalCredits, 23);
  assert.equal(req(body, `TRACK_TOTAL:${track.BA}`).actual, 0);
  assert.equal(req(body, `TRACK_TOTAL:${track.MOBILE}`).actual, 9);
  assert.equal(body.convertedToGeneralElective.reduce((s, c) => s + c.credits, 0), 9);
  assert.ok(body.convertedToGeneralElective.every((c) => c.fromTrackId === track.WEB));
});

test("남의 로드맵 진행률, 졸업 시뮬레이션은 404", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  assert.equal((await api(freshman, "GET", `/roadmaps/${roadmap.id}/progress`)).status, 404);
  assert.equal((await api(freshman, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`)).status, 404);
});

test("입학년도 졸업 요건이 있는 20학번 졸업생은 19~23학번 기준으로 계산", async () => {
  const alumni = await login("demo-alumni");
  const { status, body } = await api(alumni, "GET", "/me/extracurricular-records");
  assert.equal(status, 200);
  assert.equal(body.recognized.required, 800);
});

test("입학년도를 알 수 없는 계정(관리자)은 비교과 필요 포인트와 달성 안내가 null", async () => {
  const admin = await login("demo-admin");
  const { status, body } = await api(admin, "GET", "/me/extracurricular-records");
  assert.equal(status, 200);
  assert.equal(body.recognized.required, null);
  assert.equal(body.recognized.guide, null);
});
