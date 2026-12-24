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

// 422 오류를 학생이 이해할 문장으로. 나머지는 서버 메시지 그대로
export function trackChangeError(error) {
  if (error?.code === 'TRACK_CHANGE_NOT_ALLOWED') {
    const term = error.details?.currentTermOrdinal;
    return '트랙 변경은 3~7학기 재학생만 신청할 수 있어요' + (Number.isInteger(term) ? ` (지금 ${term}학기)` : '') + '. 학업이수가이드 38쪽';
  }
  if (error?.code === 'NO_CURRENT_TRACKS') return '학적에 지금 1·2트랙 정보가 없어 계산할 수 없어요.';
  if (error?.code === 'SAME_TRACKS') return '지금과 같은 조합이에요. 다른 트랙을 골라 주세요.';
  return error?.message ?? '계산하지 못했어요.';
}

// 졸업 판정 변화 문구. null 은 기준이 없어 판단 보류
export function eligibilityText(value) {
  return value === true ? '충족' : value === false ? '부족' : '판단 보류';
}

// 트랙 목록을 학부별로 묶음(select 의 optgroup)
export function groupByDepartment(tracks) {
  const groups = new Map();
  for (const t of tracks) {
    const key = t.department?.name ?? t.departmentName ?? '기타';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  return [...groups].map(([name, items]) => ({ name, items }));
}
