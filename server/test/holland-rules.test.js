// 홀랜드(RIASEC) 추천 규칙 단위 테스트. 기대값은 노션 "트랙 매핑표 v4" 6장 결과표 13개
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYWORDS, QUESTIONS, TRACK_PROFILES, recommendTracks, topTypes, typeScores } from "../src/holland.js";

const IT = ["MOBILE", "WEB", "BIGDATA", "DCVR", "ELEC"];
const DESIGN = ["UXUI", "VISUAL"];
const SOCIAL = ["BA", "BIZMGMT", "PUBADMIN"];
const scores = ([R, I, A, S, E, C]) => ({ R, I, A, S, E, C });

// [번호, 1트랙 범위(null = 전체), 유형 점수 R I A S E C, 키워드, 상위 2유형, 1트랙(점수), 2트랙(점수)]
const TABLE = [
  [1, IT, [7, 9, 5, 4, 5, 6], ["APP_SW"], "IR", ["MOBILE", 10], ["WEB", 9]],
  [2, IT, [4, 8, 9, 5, 5, 3], ["DESIGN_UX"], "AI", ["WEB", 9], ["UXUI", 9]],
  [3, IT, [3, 9, 3, 4, 6, 9], ["FINANCE"], "CI", ["BIGDATA", 11], ["BA", 10]],
  [4, IT, [10, 8, 4, 3, 4, 5], ["HARDWARE"], "RI", ["ELEC", 11], ["MOBILE", 9]],
  [5, IT, [6, 8, 8, 5, 5, 4], [], "IA", ["WEB", 8], ["MOBILE", 7]],
  [6, DESIGN, [4, 7, 10, 7, 5, 3], ["DESIGN_UX"], "AI", ["UXUI", 9], ["WEB", 9]],
  [7, DESIGN, [7, 5, 9, 4, 4, 3], ["GAME_VR"], "AR", ["VISUAL", 9], ["DCVR", 10]],
  [8, DESIGN, [3, 4, 8, 6, 9, 4], ["BUSINESS"], "EA", ["UXUI", 5], ["BIZMGMT", 8]],
  [9, SOCIAL, [3, 8, 3, 5, 6, 9], ["DATA_AI"], "CI", ["BA", 10], ["BIGDATA", 11]],
  [10, SOCIAL, [2, 5, 4, 9, 6, 8], ["PUBLIC"], "SC", ["PUBADMIN", 10], ["BIZMGMT", 7]],
  [11, SOCIAL, [3, 7, 5, 6, 9, 6], ["APP_SW"], "EI", ["BA", 6], ["MOBILE", 7]],
  [12, null, [6, 7, 9, 4, 4, 3], ["GAME_VR"], "AI", ["DCVR", 10], ["VISUAL", 8]],
  [13, SOCIAL, [9, 5, 4, 6, 5, 7], ["HARDWARE"], "RC", ["BA", 3], ["ELEC", 9]],
];

test("매핑표 v4 결과표 13개와 같은 상위 유형, 조합, 트랙 점수", () => {
  for (const [no, firstTrackCodes, s, keywords, top, [p, ps], [q, qs]] of TABLE) {
    const types = topTypes(scores(s), keywords);
    assert.equal(types.join(""), top, `${no}번 상위 유형`);
    const r = recommendTracks({ topTypes: types, keywords, firstTrackCodes });
    assert.deepEqual([r.primary.code, r.primary.score, r.secondary.code, r.secondary.score], [p, ps, q, qs], `${no}번 조합`);
  }
});

test("유형 점수는 유형별 2문항 합, 동점이면 키워드 유형 다음 R→I→A→S→E→C 순서", () => {
  const answers = Object.fromEntries(QUESTIONS.map((q) => [q.id, 3]));
  answers.I1 = 5; // I = 8
  assert.deepEqual(typeScores(answers), { R: 6, I: 8, A: 6, S: 6, E: 6, C: 6 });
  // 3번: C, I 가 9로 같지만 키워드(금융·숫자 관리)의 동점 처리 유형 C 가 앞
  assert.deepEqual(topTypes(scores([3, 9, 3, 4, 6, 9]), ["FINANCE"]), ["C", "I"]);
  assert.deepEqual(topTypes(scores([3, 9, 3, 4, 6, 9]), []), ["I", "C"]);
  // 5번: I, A 가 8로 같고 키워드 없음 → 순서 규칙으로 I 먼저
  assert.deepEqual(topTypes(scores([6, 8, 8, 5, 5, 4]), []), ["I", "A"]);
});

test("같은 입력이면 항상 같은 결과", () => {
  const input = { topTypes: ["A", "I"], keywords: ["DESIGN_UX"], firstTrackCodes: IT };
  assert.deepEqual(recommendTracks(input), recommendTracks(input));
});

test("1트랙은 범위 안에서만, 2트랙은 1트랙과 다름, 둘 중 하나는 1순위 유형 가중치 2 이상", () => {
  for (const [, firstTrackCodes, s, keywords] of TABLE) {
    const types = topTypes(scores(s), keywords);
    const r = recommendTracks({ topTypes: types, keywords, firstTrackCodes });
    if (firstTrackCodes) assert.ok(firstTrackCodes.includes(r.primary.code));
    assert.notEqual(r.primary.code, r.secondary.code);
    const w = (code) => TRACK_PROFILES.find((p) => p.code === code).weights[types[0]];
    assert.ok(w(r.primary.code) >= 2 || w(r.secondary.code) >= 2);
  }
});

test("고른 키워드의 가산점 트랙이 조합에 없으면 관심 분야 기준 대안 1개", () => {
  // 13번: 하드웨어 키워드인데 조합(BA + ELEC)에 ELEC 가 있어 대안 없음
  const thirteen = recommendTracks({ topTypes: ["R", "C"], keywords: ["HARDWARE"], firstTrackCodes: SOCIAL });
  assert.equal(thirteen.alternative, null);
  // 사회과학대학 입학생이 S, E 유형인데 게임·VR 에 관심: 조합에 DCVR, VISUAL 이 없으면 둘 중 점수 높은 트랙을 대안으로
  const r = recommendTracks({ topTypes: ["S", "E"], keywords: ["GAME_VR"], firstTrackCodes: SOCIAL });
  assert.ok(!["DCVR", "VISUAL"].includes(r.primary.code) && !["DCVR", "VISUAL"].includes(r.secondary.code));
  assert.equal(r.alternative.code, "VISUAL");
  // 키워드를 안 고르면 대안 없음
  assert.equal(recommendTracks({ topTypes: ["S", "E"], keywords: [], firstTrackCodes: SOCIAL }).alternative, null);
});

test("1트랙 후보가 시연 범위에 없으면 추천하지 않음(null)", () => {
  assert.equal(recommendTracks({ topTypes: ["A", "S"], keywords: [], firstTrackCodes: [] }), null);
});

test("키워드 8개와 트랙 10개 프로필이 서로 맞는 코드만 씀", () => {
  const codes = new Set(TRACK_PROFILES.map((p) => p.code));
  assert.equal(codes.size, 10);
  for (const k of KEYWORDS) for (const t of k.tracks) assert.ok(codes.has(t), `${k.code} → ${t}`);
  for (const p of TRACK_PROFILES) for (const v of Object.values(p.weights)) assert.ok(v >= 0 && v <= 3);
});
