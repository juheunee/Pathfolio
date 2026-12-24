import { apiRequest } from './api.js';
import { unit } from './graduation.js';

export function shortfalls(data) {
  const main = [], details = [];
  for (const row of data.missingCredits ?? []) {
    if (!row?.label || !row.key || !Number.isFinite(row.shortBy)) continue;
    const prominent = ['TOTAL_CREDITS', 'LIBERAL_CREDITS', 'EXTRACURRICULAR_POINTS'].includes(row.key)
      || row.key.startsWith('TRACK_TOTAL:');
    (prominent ? main : details).push(row.label + ' ' + row.shortBy + unit(row.key) + ' 부족');
  }
  return { main, details };
}

// 인정 트랙을 고르지 않아 졸업 계산이 자동 배정한 카드 번호
export const unchosenTrackItems = data =>
  (data?.plannedAssignments ?? []).filter(plan => plan.assumed).map(plan => plan.itemId);

export async function loadSimulation(id, auth, signal, publish) {
  try {
    const data = await apiRequest('/roadmaps/' + id + '/graduation-simulation', { ...auth, signal });
    if (signal.aborted) return;
    if (data?.roadmapId !== id || data.basis === undefined ||
        (data.basis && (typeof data.eligibleWithPlan !== 'boolean' ||
          !Array.isArray(data.missingCredits) || !Array.isArray(data.missingCourses)))) {
      throw new Error('졸업요건 응답을 확인할 수 없습니다.');
    }
    publish({ data });
  } catch (error) {
    if (!signal.aborted && error.status !== 401) publish({ error });
  }
}
