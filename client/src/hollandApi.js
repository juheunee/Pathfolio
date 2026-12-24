// 홀랜드(RIASEC) 트랙 추천(S-04/S-05, RECO-01) API 호출과 브라우저 임시 보관. 서버 docs/API.md 8장
// 팀 결정: 추천 결과는 DB 에 저장하지 않고 이 브라우저에만 보관(계정마다 따로)
import { apiRequest } from './api.js';

export const getHollandQuestions = auth => apiRequest('/holland/questions', auth);

export function recommendTracks(auth, body, signal) {
  return apiRequest('/explore/recommendations', { ...auth, signal, method: 'POST', body: JSON.stringify(body) });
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
