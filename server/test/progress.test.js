// 진행률, 졸업 시뮬레이션, 본인 이수 원장 조회 통합 테스트(db:migrate, db:seed 적용 후 실행)
// demo-enrolled 시드 기록: 모바일 27학점(전기 3·전필 6·전선 18), 웹공학 24학점(전기 3·전필 6·전선 15), 교양 31, 일반선택 3 = 85학점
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
  assert.equal(body.items.length, 35); // 성적 확정 29, 수강 중 6
  const alg = body.items.find((i) => i.course.code === "V020010");
  assert.equal(alg.gradeLetter, "C+");
  assert.equal(alg.recognizedTrack.name, "모바일소프트웨어트랙");
  assert.equal(body.courses.find((c) => c.code === "V020010").status, "EARNED");
  assert.equal(body.courses.find((c) => c.code === "V024005").status, "IN_PROGRESS");
  assert.equal(typeof body.courses[0].courseId, "string");
});

test("본인 비교과 원장: 학기당 200pt 상한과 이월을 적용한 인정 포인트", async () => {
  const { body } = await api(enrolled, "GET", "/me/extracurricular-records");
  assert.equal(body.items.length, 14);
  assert.ok(body.items.every((i) => i.programName && i.categoryName));
  // 150 + 200(250, 50 이월) + 170(120+50) + 160 + 130
  assert.equal(body.recognized.raw, 810);
  assert.equal(body.recognized.recognized, 810);
  assert.equal(body.recognized.terms[1].recognized, 200);
  // 3학년 2학기(6학기차): 6·7학기 200 + 8학기 400
  assert.deepEqual(body.recognized.guide, { remainingPoints: 0, remainingTerms: 3, maxAchievable: 800, achievable: true });
});

test("진행률: 실제 취득과 계획을 나누고, 두 트랙 모두 인정되는 계획 과목은 더 모자란 트랙(동률이면 1트랙)에 배정", async () => {
  const roadmap = await newRoadmap("WEB", "MOBILE");
  const term = roadmap.terms.find((t) => t.planYear === 3 && t.termCode === "1").id;
  // 수강 중 과목까지 세면 전선 부족은 모바일 3, 웹공학 0: 첫 과목은 모바일, 그 뒤 0으로 같아져 다음 과목은 1트랙 웹공학
  for (const code of ["V020016", "V020018"]) {
    const add = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, { termId: term, kind: "COURSE", courseId: course[code] });
    assert.equal(add.status, 201);
  }
  await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, { termId: term, kind: "EXTERNAL", customTitle: "정보처리기사" });

  const { status, body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/progress`);
  assert.equal(status, 200);
  assert.equal(body.earnedCredits, 85);
  assert.equal(body.inProgressCredits, 18);
  assert.equal(body.plannedCredits, 6);
  assert.equal(body.requiredCredits, 130);
  for (const [code, actual, withPlan] of [["MOBILE", 18, 21], ["WEB", 15, 24]]) {
    const elective = body.creditsByCategory.find((c) => c.key === `TRACK_MAJOR_ELECTIVE:${track[code]}`);
    assert.deepEqual([elective.actual, elective.withPlan, elective.trackId], [actual, withPlan, track[code]], code);
  }
  assert.equal(body.creditsByCategory.find((c) => c.key === `TRACK_TOTAL:${track.WEB}`).actual, 24);
  assert.equal(body.extracurricular.recognized, 810);
  assert.equal(body.pointGuide.achievable, true);
  assert.deepEqual(body.roadmapCompletion, { totalItems: 3, completedItems: 0, rate: 0 });
  assert.equal(body.basis.admissionYear, 2024);
  assert.equal(body.notice, "학교 공식 판정 아님");
});

test("졸업 시뮬레이션: 교양 카드는 과목의 교양 구분대로 계획 학점에 더함", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const termId = roadmap.terms.find((t) => t.planYear === 4 && t.termCode === "2").id;
  for (const code of ["GEN0762", "GEN0908"]) { // 선택필수교양 3, 일반교양 3
    assert.equal((await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, { termId, kind: "COURSE", courseId: course[code] })).status, 201, code);
  }
  const { body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`);
  // 계획에는 수강 중인 선택필수교양 6학점도 포함
  for (const [key, actual, withPlan] of [
    ["LIBERAL_CREDITS", 31, 43], ["LIBERAL_REQUIRED", 13, 13], ["LIBERAL_DISTRIBUTION", 15, 24], ["LIBERAL_AREAS", 5, 5],
  ]) {
    const r = req(body, key);
    assert.deepEqual([r.actual, r.withPlan, r.metWithPlan], [actual, withPlan, true], key);
  }
});

test("인정 트랙 선택: 고른 트랙에만 계획 학점을 더하고, 고르지 않으면 자동 배정(가정)", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const termId = roadmap.terms.find((t) => t.planYear === 4 && t.termCode === "2").id;
  const items = `/roadmaps/${roadmap.id}/items`;
  const add = (code, extra) => api(enrolled, "POST", items, { termId, kind: "COURSE", courseId: course[code], ...extra });
  const planned = async () => {
    const { body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`);
    const [a] = body.plannedAssignments;
    return [
      req(body, `TRACK_MAJOR_ELECTIVE:${track.MOBILE}`).withPlan, req(body, `TRACK_MAJOR_ELECTIVE:${track.WEB}`).withPlan,
      req(body, "TOTAL_CREDITS").withPlan, a.assumed,
    ];
  };

  // 시스템프로그래밍(V020016)은 두 트랙 모두 전공선택. 전선은 모바일 18, 웹공학 21(수강 중 6 포함)
  const added = await add("V020016", { recognizedTrackId: track.MOBILE });
  assert.equal(added.status, 201);
  assert.equal(added.body.recognizedTrackId, track.MOBILE);
  assert.deepEqual(await planned(), [21, 21, 106, false]);

  const patch = (recognizedTrackId) => api(enrolled, "PATCH", `${items}/${added.body.id}`, { recognizedTrackId });
  assert.equal((await patch(track.WEB)).body.recognizedTrackId, track.WEB);
  assert.deepEqual(await planned(), [18, 24, 106, false]);
  assert.equal((await patch(null)).body.recognizedTrackId, null);
  assert.deepEqual(await planned(), [21, 21, 106, true]);

  // 로드맵 조합에 없는 트랙, 그 과목을 인정하지 않는 트랙, 교과가 아닌 카드는 400
  for (const r of [await patch(track.BIGDATA), await add("V021009", { recognizedTrackId: track.WEB })]) {
    assert.equal(r.status, 400);
    assert.equal(r.body.error.details[0].field, "recognizedTrackId");
  }
  const activity = await api(enrolled, "POST", items, { termId, kind: "EXTERNAL", customTitle: "동아리" });
  assert.equal((await api(enrolled, "PATCH", `${items}/${activity.body.id}`, { recognizedTrackId: track.WEB })).status, 400);
});

test("배치 검사의 인정 트랙 후보: 두 트랙이 인정하는 과목만, 이미 이수한 과목은 성적표 기준이라 빈 목록", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const termId = roadmap.terms.find((t) => t.planYear === 4 && t.termCode === "2").id;
  const candidates = async (code, isRetake = false) => {
    const { status, body } = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/plan-check`, { termId, courseId: course[code], isRetake });
    assert.equal(status, 200, code);
    return body.selectableTracks.map((t) => [t.id, t.category]);
  };
  assert.deepEqual(await candidates("V020016"), [[track.MOBILE, "MAJOR_ELECTIVE"], [track.WEB, "MAJOR_ELECTIVE"]]);
  assert.deepEqual(await candidates("V021009"), []);
  assert.deepEqual(await candidates("V020010", true), []);
});

test("로드맵의 트랙을 바꾸면 새 조합에 없는 인정 트랙만 선택 해제", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const termId = roadmap.terms.find((t) => t.planYear === 4 && t.termCode === "2").id;
  for (const [code, chosen] of [["V020016", "MOBILE"], ["V020018", "WEB"]]) {
    const r = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, { termId, kind: "COURSE", courseId: course[code], recognizedTrackId: track[chosen] });
    assert.equal(r.status, 201, code);
  }
  const { status, body } = await api(enrolled, "PATCH", `/roadmaps/${roadmap.id}`, { secondaryTrackId: track.BIGDATA });
  assert.equal(status, 200);
  const chosen = body.terms.flatMap((t) => t.items).map((i) => [i.courseCode, i.recognizedTrackId]);
  assert.deepEqual(chosen, [["V020016", track.MOBILE], ["V020018", null]]);
});

test("시연 로드맵 판정: 졸업생은 실제 충족, 재학생 대표는 계획대로면 충족, 비교용은 부족", async () => {
  const verdict = async (token, title) => {
    const { body: mine } = await api(token, "GET", "/me/roadmaps");
    const { body } = await api(token, "GET", `/roadmaps/${mine.items.find((r) => r.title === title).id}/graduation-simulation`);
    return [body.eligibleActual, body.eligibleWithPlan];
  };
  assert.deepEqual(await verdict(await login("demo-alumni"), "모바일 앱 개발자 취업 로드맵"), [true, true]);
  assert.deepEqual(await verdict(enrolled, "웹 백엔드 준비 계획"), [false, true]);
  assert.deepEqual(await verdict(enrolled, "모바일, 웹 기본 계획"), [false, false]);
});

test("시연 계정 이수 기록: 2024-1 부터는 그 학기 개설 기록이 있는 과목만, 학기당 18학점 이하", async () => {
  const notOffered = await query(
    `SELECT a.login_id AS "loginId", c.code AS "code", r.taken_year AS "year", r.term_code AS "term"
       FROM academic_records r JOIN accounts a ON a.id = r.account_id JOIN courses c ON c.id = r.course_id
      WHERE a.login_id LIKE 'demo-%' AND r.taken_year >= 2024
        AND NOT EXISTS (SELECT 1 FROM course_offered_terms o
                         WHERE o.course_id = r.course_id AND o.academic_year = r.taken_year AND o.term_code = r.term_code)`,
  );
  assert.deepEqual(notOffered, []);
  const overloaded = await query(
    `SELECT a.login_id AS "loginId", r.taken_year AS "year", r.term_code AS "term", SUM(r.earned_credits) AS "credits"
       FROM academic_records r JOIN accounts a ON a.id = r.account_id
      WHERE a.login_id LIKE 'demo-%' GROUP BY a.login_id, r.taken_year, r.term_code HAVING SUM(r.earned_credits) > 18`,
  );
  assert.deepEqual(overloaded, []);
});

test("졸업 시뮬레이션: 부족한 요건과 아직 넣지 않은 전필 과목, 학교 공식 판정 아님", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const { status, body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`);
  assert.equal(status, 200);
  assert.equal(body.eligibleActual, false);
  assert.equal(body.eligibleWithPlan, false);
  assert.equal(body.actual.totalCredits, 85);
  assert.equal(body.missingCredits.find((m) => m.key === "TOTAL_CREDITS").shortBy, 27); // 130 - 취득 85 - 수강 중 18
  const webMissing = body.missingCourses.filter((c) => c.trackId === track.WEB).map((c) => c.code).sort();
  assert.deepEqual(webMissing, ["V020026", "V024006", "V024008", "V024009"]); // V024003, V024004 는 이미 이수, V024005 는 수강 중
  assert.equal(req(body, `TRACK_MAJOR_REQUIRED:${track.MOBILE}`).actual, 6);
  assert.equal(body.notice, "학교 공식 판정 아님");
});

test("트랙 조합이 다른 로드맵: 조합에 없는 웹공학 학점은 일반선택으로 바뀌고 BA 는 0학점", async () => {
  const roadmap = await newRoadmap("MOBILE", "BA");
  const { body } = await api(enrolled, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`);
  assert.equal(body.actual.totalCredits, 85);
  assert.equal(req(body, `TRACK_TOTAL:${track.BA}`).actual, 0);
  assert.equal(req(body, `TRACK_TOTAL:${track.MOBILE}`).actual, 27);
  assert.equal(body.convertedToGeneralElective.reduce((s, c) => s + c.credits, 0), 24);
  assert.ok(body.convertedToGeneralElective.every((c) => c.fromTrackId === track.WEB));
});

test("남의 로드맵 진행률, 졸업 시뮬레이션은 404", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  assert.equal((await api(freshman, "GET", `/roadmaps/${roadmap.id}/progress`)).status, 404);
  assert.equal((await api(freshman, "GET", `/roadmaps/${roadmap.id}/graduation-simulation`)).status, 404);
});

test("입학년도 졸업 요건이 있는 22학번 졸업생은 19~23학번 기준으로 계산", async () => {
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

test("인정 트랙 바꿔 보기: 옮긴 과목의 요건만 달라지고 저장하지 않음", async () => {
  const { body: mine } = await api(enrolled, "GET", "/me/roadmaps");
  const { id } = mine.items.find((r) => r.title === "웹 백엔드 준비 계획");
  const read = async () => [
    (await api(enrolled, "GET", `/roadmaps/${id}/graduation-simulation`)).body,
    (await api(enrolled, "GET", "/me/academic-records")).body,
  ];
  const saved = await read();
  const simulate = (moves) => api(enrolled, "POST", `/roadmaps/${id}/recognition-simulation`, { moves });

  const now = await simulate([]);
  assert.equal(now.status, 200);
  assert.equal(now.body.courses.length, 13);
  // 2026-2 수강 중인 네트워크프로그래밍과 컴퓨터비젼은 웹공학에서 모바일로 옮길 수 있다.
  const inProgress = now.body.courses.filter((c) => c.status === "IN_PROGRESS");
  assert.deepEqual(inProgress.map((c) => c.code).sort(), ["V020017", "V020019"]);
  for (const c of inProgress) {
    assert.deepEqual([c.from, c.to], [
      { trackId: track.WEB, category: "MAJOR_ELECTIVE" }, { trackId: track.MOBILE, category: "MAJOR_ELECTIVE" },
    ]);
  }
  assert.deepEqual([now.body.changes, now.body.reassigned], [[], []]);

  // 안드로이드프로그래밍(V021004)은 모바일 전공필수, 웹공학 전공선택
  const android = now.body.courses.find((c) => c.code === "V021004");
  assert.deepEqual([android.from, android.to], [
    { trackId: track.MOBILE, category: "MAJOR_REQUIRED" }, { trackId: track.WEB, category: "MAJOR_ELECTIVE" },
  ]);
  const { status, body } = await simulate([{ courseId: android.courseId, trackId: track.WEB }]);
  assert.equal(status, 200);
  assert.deepEqual([body.before.eligibleWithPlan, body.after.eligibleWithPlan], [true, false]);
  const required = req({ requirements: body.changes }, `TRACK_MAJOR_REQUIRED:${track.MOBILE}`);
  assert.deepEqual([required.required, required.before, required.after], [15, { actual: 6, withPlan: 15 }, { actual: 3, withPlan: 12 }]);
  assert.equal(req({ requirements: body.changes }, "TOTAL_CREDITS"), undefined);
  assert.deepEqual(await read(), saved);
});

test("인정 트랙 바꿔 보기: 남의 로드맵은 404, 옮길 수 없는 과목과 중복은 400, 실제 트랙과 다른 조합과 졸업생은 후보 없음", async () => {
  const roadmap = await newRoadmap("MOBILE", "WEB");
  const simulate = (token, id, moves) => api(token, "POST", `/roadmaps/${id}/recognition-simulation`, { moves });
  assert.equal((await simulate(freshman, roadmap.id, [])).status, 404);

  const move = (code, to) => ({ courseId: course[code], trackId: track[to] });
  for (const [name, moves] of [
    ["이수하지 않은 과목", [move("V020016", "WEB")]],
    ["한 트랙만 인정하는 과목", [move("CTE0001", "WEB")]],
    ["이미 인정받은 트랙", [move("V021004", "MOBILE")]],
    ["조합에 없는 트랙", [move("V021004", "BIGDATA")]],
    ["같은 과목 두 번", [move("V021004", "WEB"), move("V021004", "WEB")]],
  ]) assert.equal((await simulate(enrolled, roadmap.id, moves)).status, 400, name);

  const other = await newRoadmap("MOBILE", "BIGDATA");
  assert.deepEqual((await simulate(enrolled, other.id, [])).body.courses, []);
  const alumni = await login("demo-alumni");
  const { body: mine } = await api(alumni, "GET", "/me/roadmaps");
  assert.deepEqual((await simulate(alumni, mine.items[0].id, [])).body.courses, []);
});
