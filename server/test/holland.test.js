// 홀랜드 문항, 1·2트랙 조합 추천 API 통합 테스트(db:migrate, db:seed 적용 후 실행). 저장하는 데이터 없음
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool } from "../src/db.js";

let server;
let baseUrl;
let freshman;
let admin;

async function api(token, method, path, body) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

async function login(loginId) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password: process.env.DEMO_PASSWORD }),
  });
  return (await res.json()).accessToken;
}

// 매핑표 1번(앱 개발 관심): R 7, I 9, A 5, S 4, E 5, C 6
const APP_ANSWERS = { R1: 4, R2: 3, I1: 5, I2: 4, A1: 3, A2: 2, S1: 2, S2: 2, E1: 3, E2: 2, C1: 3, C2: 3 };

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  freshman = await login("demo-freshman"); // 컴퓨터공학부(IT공과대학)
  admin = await login("demo-admin"); // 학적 정보 없음
});

after(async () => {
  server.close();
  await closePool();
});

test("로그인이 필요함", async () => {
  assert.equal((await api(null, "GET", "/holland/questions")).status, 401);
  assert.equal((await api(null, "POST", "/explore/recommendations", { inputMethod: "DIRECT", selectedTypes: ["R", "I"] })).status, 401);
});

test("문항 12개, 유형 6개, 키워드 8개와 규칙 버전", async () => {
  const { status, body } = await api(freshman, "GET", "/holland/questions");
  assert.equal(status, 200);
  assert.equal(body.ruleVersion, "riasec-map-v4");
  assert.equal(body.questions.length, 12);
  assert.equal(body.types.length, 6);
  assert.equal(body.keywords.length, 8);
  assert.equal(body.maxKeywords, 2);
  assert.match(body.externalTest.url, /^https:\/\/www\.work24\.go\.kr/);
});

test("문항 답으로 추천: 컴공 신입생 앱 개발 관심 → 모바일소프트웨어 + 웹공학(같은 학부)", async () => {
  const { status, body } = await api(freshman, "POST", "/explore/recommendations", {
    inputMethod: "QUESTIONNAIRE",
    answers: APP_ANSWERS,
    keywords: ["APP_SW"],
  });
  assert.equal(status, 200);
  assert.deepEqual(body.typeScores, { R: 7, I: 9, A: 5, S: 4, E: 5, C: 6 });
  assert.deepEqual(body.topTypes.map((t) => t.code), ["I", "R"]);
  assert.deepEqual(body.firstTrackScope, { allColleges: false, collegeName: "IT공과대학" });
  assert.equal(body.recommendation.primaryTrack.code, "MOBILE");
  assert.equal(body.recommendation.primaryTrack.score, 10);
  assert.equal(body.recommendation.secondaryTrack.code, "WEB");
  assert.equal(body.recommendation.sameDepartment, true);
  assert.equal(typeof body.recommendation.primaryTrack.id, "string");
  assert.ok(body.recommendation.primaryTrack.reason.length > 0);
  assert.equal(body.alternative, null);
  assert.match(body.notice, /공식 진단 결과가 아닙니다/);

  // 같은 입력이면 같은 결과
  const again = await api(freshman, "POST", "/explore/recommendations", { inputMethod: "QUESTIONNAIRE", answers: APP_ANSWERS, keywords: ["APP_SW"] });
  assert.deepEqual(again.body, body);
});

test("유형 직접 선택: A, I + 디자인·사용자경험 → 웹공학 + UX/UI디자인(다른 학부, 다른 단과대학)", async () => {
  const { status, body } = await api(freshman, "POST", "/explore/recommendations", {
    inputMethod: "DIRECT",
    selectedTypes: ["A", "I"],
    keywords: ["DESIGN_UX"],
  });
  assert.equal(status, 200);
  assert.equal(body.typeScores, null);
  assert.deepEqual(body.topTypes.map((t) => [t.code, t.score]), [["A", null], ["I", null]]);
  assert.equal(body.recommendation.primaryTrack.code, "WEB");
  assert.equal(body.recommendation.secondaryTrack.code, "UXUI");
  assert.equal(body.recommendation.sameDepartment, false);
  assert.equal(body.recommendation.sameCollege, false);
});

test("학적 정보가 없는 계정은 1트랙을 전체 트랙에서 고름", async () => {
  const { status, body } = await api(admin, "POST", "/explore/recommendations", { inputMethod: "DIRECT", selectedTypes: ["A", "I"], keywords: ["GAME_VR"] });
  assert.equal(status, 200);
  assert.deepEqual(body.firstTrackScope, { allColleges: true, collegeName: null });
  assert.equal(body.recommendation.primaryTrack.code, "DCVR");
});

test("입력 오류는 400", async () => {
  const bad = async (body) => (await api(freshman, "POST", "/explore/recommendations", body)).status;
  assert.equal(await bad({}), 400);
  assert.equal(await bad({ inputMethod: "QUESTIONNAIRE", answers: { ...APP_ANSWERS, R1: 6 } }), 400);
  const { C2, ...missing } = APP_ANSWERS;
  assert.equal(await bad({ inputMethod: "QUESTIONNAIRE", answers: missing }), 400);
  assert.equal(await bad({ inputMethod: "DIRECT", selectedTypes: ["A", "A"] }), 400);
  assert.equal(await bad({ inputMethod: "DIRECT", selectedTypes: ["A"] }), 400);
  assert.equal(await bad({ inputMethod: "DIRECT", selectedTypes: ["A", "I"], keywords: ["APP_SW", "DATA_AI", "PUBLIC"] }), 400);
  assert.equal(await bad({ inputMethod: "DIRECT", selectedTypes: ["A", "I"], keywords: ["NO_SUCH"] }), 400);
});
