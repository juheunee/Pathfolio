// 트랙 변경 시뮬레이션(S-22, EXPL-04) API 호출과 화면용 정리. 서버 docs/API.md 트랙 변경 시뮬레이션
import { apiRequest, isRoadmapId } from './api.js';

// 지금 조합과 같은지(1·2트랙 순서만 바꾼 경우 포함). 서버도 422 SAME_TRACKS 로 막지만 요청 전에 안내
export function sameCombination(current, primaryId, secondaryId) {
  if (!current?.primary || !current?.secondary) return false;
  const now = [current.primary, current.secondary].sort().join('/');
  return now === [primaryId, secondaryId].sort().join('/');
}

// 화면 선택값 → 요청 본문. 로드맵은 고른 경우만 넣음
export function trackChangeRequest({ primaryId, secondaryId, roadmapId }) {
  const body = { newPrimaryTrackId: primaryId, newSecondaryTrackId: secondaryId };
  if (isRoadmapId(roadmapId)) body.roadmapId = roadmapId;
  return body;
}

export function simulateTrackChange(auth, selection, signal) {
  return apiRequest('/me/track-change-simulation', {
    ...auth, signal, method: 'POST', body: JSON.stringify(trackChangeRequest(selection)),
  });
}

// 지금 학적으로 계산할 수 없는 이유. 계산할 수 있으면 null. 학기 세는 기준은 서버와 같음
export function trackChangeBlock({ role, gradeLevel, currentTermCode, actualPrimaryTrack, actualSecondaryTrack }) {
  const term = role === 'STUDENT' && gradeLevel ? (gradeLevel - 1) * 2 + (currentTermCode === '2' ? 2 : 1) : null;
  if (!(term >= 3 && term <= 7)) return trackChangeError({ code: 'TRACK_CHANGE_NOT_ALLOWED', details: { currentTermOrdinal: term } });
  return actualPrimaryTrack && actualSecondaryTrack ? null : trackChangeError({ code: 'NO_CURRENT_TRACKS' });
}

// 422 오류를 학생이 이해할 문장으로. 나머지는 서버 메시지 그대로
export function trackChangeError(error) {
  if (error?.code === 'TRACK_CHANGE_NOT_ALLOWED') {
    const term = error.details?.currentTermOrdinal;
    return '트랙은 3~7학기 재학생만 바꿀 수 있어요' + (Number.isInteger(term) ? `(지금 ${term}학기).` : '.');
  }
  if (error?.code === 'NO_CURRENT_TRACKS') return '등록된 내 트랙이 없어 계산할 수 없어요.';
  if (error?.code === 'SAME_TRACKS') return '지금과 같은 조합이에요. 다른 트랙을 골라 주세요.';
  return error?.message ?? '계산하지 못했어요.';
}

// 졸업 판정 변화 문구. null 은 기준이 없어 판단 보류
export function eligibilityText(value) {
  return value === true ? '충족' : value === false ? '부족' : '판단 보류';
}

// 결과 맨 위 결론 한 줄(UI 점검 7번). 서버가 준 값만 문장으로 옮김
// 예: "빅데이터트랙으로 바꾸면 웹공학트랙에서 인정받던 24학점이 일반선택으로 바뀌고, 빅데이터트랙은 21학점이 더 필요해요(남은 정규학기 2학기)."
export function trackChangeSummary({ currentTracks, newTracks, convertedCredits, newTrackStatus, remainingTerms }) {
  const newIds = new Set(newTracks.map(t => t.trackId));
  const currentIds = new Set(currentTracks.map(t => t.trackId));
  const added = newTracks.filter(t => !currentIds.has(t.trackId)).map(t => t.name);
  const removed = currentTracks.filter(t => !newIds.has(t.trackId)).map(t => t.name);
  const lead = added.length ? `${added.join(', ')}으로 바꾸면 ` : '트랙을 바꾸면 ';
  const convert = convertedCredits > 0
    ? `${removed.join(', ') || '빠지는 트랙'}에서 인정받던 ${convertedCredits}학점이 일반선택으로 바뀌고, `
    : '일반선택으로 바뀌는 학점은 없고, ';
  // 트랙별 부족 학점은 구분(전공기초·전필·전선)별 부족분의 합. 합계의 shortBy 만 쓰면 전필을 넘게 들은 학점이
  // 전선 부족분을 가려 실제보다 적게 나옴(전필 초과분은 전선으로 인정되지 않음, 학업이수가이드 24쪽)
  const shortOf = t => {
    const byCategory = (t.byCategory ?? []).reduce((sum, c) => sum + (c.shortBy ?? 0), 0);
    return Math.max(byCategory, t.shortBy ?? 0);
  };
  const short = newTrackStatus.map(t => ({ name: t.name, shortBy: shortOf(t) })).filter(t => t.shortBy > 0);
  const need = short.length
    ? `${short.map(t => `${t.name}은 ${t.shortBy}학점`).join(', ')}이 더 필요해요`
    : '바꾼 조합의 트랙 학점은 모두 채워요';
  const terms = short.length && remainingTerms != null ? `(남은 정규학기 ${remainingTerms}학기)` : '';
  return `${lead}${convert}${need}${terms}.`;
}

// 트랙 목록 묶음은 트랙 조합 비교와 같은 기준(trackGroups.js)
export { groupByDepartment } from './trackGroups.js';
