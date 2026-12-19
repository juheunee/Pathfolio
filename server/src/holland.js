// 홀랜드(RIASEC) 자체 검사로 1·2트랙 조합 추천(RECO-01). DB 없이 규칙만 계산하는 순수 함수
// 기준: 노션 "전공 추천용 자체 테스트 (홀랜드 RIASEC) 및 트랙 매핑표 v4"(riasec-map-v4)
// 문항, 키워드, 트랙 가중치는 팀이 정한 값이며 공식 진단 결과가 아님. 같은 입력이면 항상 같은 결과

export const RULE_VERSION = "riasec-map-v4";

// 동점일 때 쓰는 유형 순서
export const TYPES = [
  { code: "R", label: "현실형" },
  { code: "I", label: "탐구형" },
  { code: "A", label: "예술형" },
  { code: "S", label: "사회형" },
  { code: "E", label: "진취형" },
  { code: "C", label: "관습형" },
];
const TYPE_ORDER = TYPES.map((t) => t.code);

export const SCALE = { min: 1, max: 5, hint: "잘 모르겠으면 3(보통)을 고르세요." };

// 유형마다 2문항(5점 척도). 팀이 직접 쓴 문항(고용24 문항 아님)
export const QUESTIONS = [
  { id: "R1", type: "R", text: "기기나 부품, 하드웨어를 직접 만지고 조립·수리하는 활동이 흥미롭다." },
  { id: "R2", type: "R", text: "추상적인 이론보다 눈에 보이는 결과물을 직접 구현하거나 제작할 때 성취감을 느낀다." },
  { id: "I1", type: "I", text: "데이터나 현상의 원인을 논리적으로 분석하고 패턴을 찾아내는 과정이 즐겁다." },
  { id: "I2", type: "I", text: "복잡한 문제를 만났을 때 자료를 찾아 깊이 파고들어 해결책을 도출하는 편이다." },
  { id: "A1", type: "A", text: "나만의 아이디어를 글, 영상, 디자인, 콘텐츠 등 새로운 형태로 표현하는 것을 좋아한다." },
  { id: "A2", type: "A", text: "정해진 틀대로 따르기보다 자유롭게 기획하고 미적·감각적 요소를 다듬는 작업이 잘 맞는다." },
  { id: "S1", type: "S", text: "다른 사람의 이야기를 듣고 고민을 함께 해결하거나, 아는 내용을 알기 쉽게 설명하는 일이 보람차다." },
  { id: "S2", type: "S", text: "혼자 일하기보다 팀원들과 소통하며 공동의 목표나 사회적 가치를 만드는 활동에 에너지가 난다." },
  { id: "E1", type: "E", text: "프로젝트나 모임에서 방향을 제시하고, 사람들을 설득해 목표를 달성하는 역할이 잘 맞는다." },
  { id: "E2", type: "E", text: "시장 트렌드나 비즈니스 기회를 포착해 수익 모델이나 새로운 서비스를 기획하는 데 관심이 많다." },
  { id: "C1", type: "C", text: "복잡한 자료나 일정, 수치를 기준에 맞춰 깔끔하게 정리하고 관리하는 일을 잘한다." },
  { id: "C2", type: "C", text: "명확한 규칙과 절차 안에서 실수 없이 꼼꼼하게 업무를 완수할 때 안정감을 느낀다." },
];

// 관심 키워드(0~2개): 동점 처리 유형, 가산점(+2) 트랙
export const KEYWORDS = [
  { code: "APP_SW", label: "앱·소프트웨어", tieType: "I", tracks: ["MOBILE", "WEB"] },
  { code: "DATA_AI", label: "데이터·AI", tieType: "I", tracks: ["BIGDATA", "BA"] },
  { code: "HARDWARE", label: "하드웨어·전자기기", tieType: "R", tracks: ["ELEC", "MOBILE"] },
  { code: "GAME_VR", label: "게임·VR·영상", tieType: "A", tracks: ["DCVR", "VISUAL"] },
  { code: "DESIGN_UX", label: "디자인·사용자경험", tieType: "A", tracks: ["UXUI", "VISUAL", "WEB"] },
  { code: "BUSINESS", label: "경영·창업", tieType: "E", tracks: ["BIZMGMT", "BA"] },
  { code: "FINANCE", label: "금융·숫자 관리", tieType: "C", tracks: ["BA", "BIGDATA"] },
  { code: "PUBLIC", label: "사람·사회·공공", tieType: "S", tracks: ["PUBADMIN", "BIZMGMT"] },
];
export const MAX_KEYWORDS = 2;

// 트랙 RIASEC 가중치(0~3, 팀이 정한 값)와 한 줄 근거. 배열 순서가 마지막 동점 처리 순서(매핑표 1장)
export const TRACK_PROFILES = [
  { code: "MOBILE", weights: { R: 2, I: 3, A: 1, S: 0, E: 1, C: 1 }, reason: "논리적으로 앱을 설계하고 실제 기기에서 동작하는 결과물을 만든다" },
  { code: "WEB", weights: { R: 1, I: 3, A: 2, S: 0, E: 1, C: 1 }, reason: "서비스의 구조를 설계하고 사용자가 보는 화면까지 구현한다" },
  { code: "BIGDATA", weights: { R: 0, I: 3, A: 0, S: 0, E: 1, C: 3 }, reason: "데이터를 체계적으로 모으고 분석해 패턴을 찾는다" },
  { code: "DCVR", weights: { R: 2, I: 2, A: 3, S: 0, E: 0, C: 0 }, reason: "기술로 게임·VR 같은 몰입형 콘텐츠를 만든다" },
  { code: "ELEC", weights: { R: 3, I: 3, A: 0, S: 0, E: 0, C: 1 }, reason: "회로와 하드웨어를 직접 설계하고 다룬다" },
  { code: "UXUI", weights: { R: 0, I: 1, A: 3, S: 2, E: 1, C: 0 }, reason: "사용자를 이해하고 그 경험을 화면으로 디자인한다" },
  { code: "VISUAL", weights: { R: 1, I: 0, A: 3, S: 1, E: 1, C: 0 }, reason: "아이디어를 시각적으로 표현하고 전달한다" },
  { code: "BA", weights: { R: 0, I: 2, A: 0, S: 0, E: 2, C: 3 }, reason: "데이터로 경영 의사결정을 돕는다" },
  { code: "BIZMGMT", weights: { R: 0, I: 0, A: 0, S: 2, E: 3, C: 1 }, reason: "조직과 사람을 이끌며 사업을 기획한다" },
  { code: "PUBADMIN", weights: { R: 0, I: 1, A: 0, S: 3, E: 1, C: 2 }, reason: "공공의 문제를 제도와 절차로 해결한다" },
];

// 공식 검사로 이어 주는 링크(고용24 홈 → 직업심리검사 → 직업선호도검사). 하위 주소는 자주 바뀌어 홈 주소만 둠
export const EXTERNAL_TEST = {
  label: "고용24 직업선호도검사",
  url: "https://www.work24.go.kr",
  guide: "고용24에서 회원가입 후 '직업심리검사' 메뉴의 직업선호도검사(S형 약 25분, L형 약 60분)를 받을 수 있습니다.",
};

// 1트랙을 입학 단과대학과 관계없이 고를 수 있는 학부(전공자율선택제)
export const FREE_FIRST_TRACK_DEPARTMENTS = ["상상력인재학부"];

/** 문항 답(문항 ID → 1~5)으로 유형 점수(2~10) */
export function typeScores(answers) {
  const scores = Object.fromEntries(TYPE_ORDER.map((t) => [t, 0]));
  for (const q of QUESTIONS) scores[q.type] += answers[q.id];
  return scores;
}

/** 상위 2유형. 동점이면 고른 키워드의 동점 처리 유형 +0.5, 그래도 같으면 R→I→A→S→E→C */
export function topTypes(scores, keywordCodes = []) {
  const tieTypes = new Set(keywordCodes.map((k) => KEYWORDS.find((x) => x.code === k).tieType));
  const adjusted = (t) => scores[t] + (tieTypes.has(t) ? 0.5 : 0);
  return [...TYPE_ORDER].sort((a, b) => adjusted(b) - adjusted(a) || TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b)).slice(0, 2);
}

/**
 * 1·2트랙 조합 추천
 * @param input.topTypes [1순위, 2순위] 유형 코드
 * @param input.keywords 고른 키워드 코드(0~2개)
 * @param input.firstTrackCodes 1트랙으로 고를 수 있는 트랙 코드(입학 단과대학 트랙, 제한 없으면 전체)
 * @param input.availableCodes DB 에 있는 트랙 코드(프로필이 있어도 DB 에 없으면 제외)
 */
export function recommendTracks({ topTypes: [first, second], keywords = [], firstTrackCodes, availableCodes }) {
  const available = new Set(availableCodes ?? TRACK_PROFILES.map((p) => p.code));
  const profiles = TRACK_PROFILES.filter((p) => available.has(p.code));
  const order = (code) => TRACK_PROFILES.findIndex((p) => p.code === code);
  const bonusTracks = new Set(keywords.flatMap((k) => KEYWORDS.find((x) => x.code === k).tracks));

  // 트랙 점수 = 2 × 1순위 가중치 + 2순위 가중치 + 키워드 가산점 트랙이면 2(키워드 여러 개여도 한 번)
  const score = (p) => 2 * p.weights[first] + p.weights[second] + (bonusTracks.has(p.code) ? 2 : 0);
  const scored = new Map(profiles.map((p) => [p.code, { ...p, score: score(p) }]));

  const firstAllowed = new Set(firstTrackCodes ?? profiles.map((p) => p.code));
  let best = null;
  for (const a of profiles) {
    if (!firstAllowed.has(a.code)) continue;
    for (const b of profiles) {
      if (b.code === a.code) continue;
      // 두 트랙 중 하나는 1순위 유형 가중치가 2 이상
      if (a.weights[first] < 2 && b.weights[first] < 2) continue;
      const sa = scored.get(a.code).score;
      const sb = scored.get(b.code).score;
      const candidate = { a, b, sum: sa + sb, sa };
      if (
        !best ||
        candidate.sum > best.sum ||
        (candidate.sum === best.sum &&
          (candidate.sa > best.sa ||
            (candidate.sa === best.sa &&
              (order(a.code) < order(best.a.code) || (order(a.code) === order(best.a.code) && order(b.code) < order(best.b.code))))))
      ) {
        best = candidate;
      }
    }
  }
  if (!best) return null;

  const pick = (p) => ({ code: p.code, score: scored.get(p.code).score, reason: p.reason, keywordBonus: bonusTracks.has(p.code) });

  // 키워드를 골랐는데 두 트랙 모두 그 키워드의 가산점 트랙이 아니면, 가산점 트랙 중 점수가 가장 높은 트랙을 대안으로
  let alternative = null;
  if (keywords.length > 0 && !bonusTracks.has(best.a.code) && !bonusTracks.has(best.b.code)) {
    const candidates = [...scored.values()].filter((p) => bonusTracks.has(p.code));
    candidates.sort((x, y) => y.score - x.score || order(x.code) - order(y.code));
    if (candidates[0]) alternative = pick(candidates[0]);
  }

  return { primary: pick(best.a), secondary: pick(best.b), alternative };
}
