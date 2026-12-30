import { apiRequest, isRoadmapId } from './api.js';
import { selectedRoadmap, validReport } from './graduation.js';

export async function getAcademicProgress(token, onUnauthenticated, signal) {
  const auth = { token, onUnauthenticated, signal };
  const list = await apiRequest('/me/roadmaps', auth);
  if (!Array.isArray(list?.items)) throw new Error('로드맵 목록을 확인할 수 없습니다.');
  if (!list.items.length) return {};
  const map = selectedRoadmap(list.items, null);
  if (!isRoadmapId(map?.id)) throw new Error('로드맵 정보를 확인할 수 없습니다.');
  const path = '/roadmaps/' + map.id + '/progress';
  const report = await apiRequest(path, auth);
  if (!validReport(path, report)) throw new Error('이수 기준을 확인할 수 없습니다.');
  return { map, report };
}

// 취득 대비 기준의 표시값만 구한다. 계획 포함 부족분이나 졸업 가능 여부와 구분한다.
export function creditDisplay(row) {
  const { actual, required } = row ?? {};
  if (!Number.isFinite(actual) || !Number.isFinite(required) || required <= 0) return null;
  return { actual, required, left: Math.max(0, required - actual), percent: Math.floor(actual / required * 100) };
}
