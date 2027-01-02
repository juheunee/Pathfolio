// 홀랜드(RIASEC) 트랙 추천(S-04/S-05, RECO-01) API 호출과 브라우저 임시 보관. 서버 docs/API.md 8장
// 팀 결정: 추천 결과는 DB 에 저장하지 않고 이 브라우저에만 보관(계정마다 따로)
import { apiRequest } from './api.js';

export const getHollandQuestions = auth => apiRequest('/holland/questions', auth);

export function recommendTracks(auth, body, signal) {
  return apiRequest('/explore/recommendations', { ...auth, signal, method: 'POST', body: JSON.stringify(body) });
}

// 흥미 유형 이름
export const TYPE_LABELS = { R: '현실형', I: '탐구형', A: '예술형', S: '사회형', E: '진취형', C: '관습형' };
// 유형별 한 줄 설명. 미국 노동부 O*NET 의 흥미 유형 정의를 요약
export const TYPE_HELP = {
  R: '기계나 도구를 다루며 직접 만들고 고치는 일을 좋아해요.',
  I: '현상을 관찰하고 분석해 원인을 알아내는 일을 좋아해요.',
  A: '글, 영상, 디자인처럼 새로운 것을 만들어 표현하는 일을 좋아해요.',
  S: '다른 사람을 돕고 가르치며 함께하는 일을 좋아해요.',
  E: '사람들을 설득하고 이끌어 목표를 이루는 일을 좋아해요.',
  C: '자료와 일정을 정해진 기준에 맞춰 정리하는 일을 좋아해요.',
};

// 결과 화면의 유형별 점수: 추천에 쓴 상위 2개를 앞에 두고 나머지는 점수가 높은 순
export function sortedScores({ typeScores, topTypes }) {
  const top = topTypes.map(t => t.code);
  const rank = code => (top.includes(code) ? top.indexOf(code) : top.length);
  return Object.entries(typeScores).map(([code, score]) => ({ code, label: TYPE_LABELS[code], score, top: top.includes(code) }))
    .sort((a, b) => rank(a.code) - rank(b.code) || b.score - a.score);
}

// 화면 입력 → 요청 본문. 다 고르지 않았으면 null(버튼 비활성)
export function recommendationRequest({ method, answers, selectedTypes, keywords }, questions) {
  if (method === 'DIRECT') {
    const [a, b] = selectedTypes;
    return a && b && a !== b ? { inputMethod: 'DIRECT', selectedTypes: [a, b], keywords } : null;
  }
  if (!questions.length || questions.some(q => !Number.isInteger(answers[q.id]))) return null;
  return { inputMethod: 'QUESTIONNAIRE', answers: Object.fromEntries(questions.map(q => [q.id, answers[q.id]])), keywords };
}

// 관심 키워드 토글. 최대 개수를 넘으면 그대로 둠
export function toggleKeyword(list, code, max) {
  if (list.includes(code)) return list.filter(k => k !== code);
  return list.length >= max ? list : [...list, code];
}

// 브라우저 보관(다른 계정 결과가 보이지 않게 계정 ID 로 나눔). 저장소를 못 쓰는 환경이면 조용히 건너뜀
const keyOf = accountId => 'pathfolio.holland.' + accountId;

export function loadSavedResult(accountId, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(keyOf(accountId)) ?? 'null');
    return saved?.result?.ruleVersion ? saved : null;
  } catch {
    return null;
  }
}

export function saveResult(accountId, result, storage = globalThis.localStorage, now = new Date()) {
  try {
    storage?.setItem(keyOf(accountId), JSON.stringify({ savedAt: now.toISOString(), result }));
  } catch {
    // 저장 실패해도 결과 화면은 그대로 보여 줌
  }
}

export function clearSavedResult(accountId, storage = globalThis.localStorage) {
  try { storage?.removeItem(keyOf(accountId)); } catch { /* 무시 */ }
}
