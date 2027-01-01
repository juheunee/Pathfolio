import { apiRequest, isRoadmapId } from './api.js';
import { LIBERAL_LABELS } from './trackInfo.js';

// 필터 한 칸 변경. 교양은 트랙에 속하지 않아 교양 구분과 트랙을 함께 두지 않고, 영역은 선택필수교양에서만 유지
export function changeFilter(filters, key, value) {
  const next = { ...filters, [key]: value };
  if (key === 'trackId' && value && LIBERAL_LABELS[next.category]) next.category = '';
  if (key === 'category' && LIBERAL_LABELS[value]) next.trackId = '';
  if (next.category !== 'LIBERAL_DISTRIBUTION') next.liberalArea = '';
  return next;
}

export function courseQuery(filters, cursor) {
  const params = new URLSearchParams({ limit: '20' });
  for (const key of ['query', 'category', 'liberalArea', 'trackId', 'credits', 'termCode']) {
    const value = filters[key]?.trim();
    if (value) params.set(key, value);
  }
  if (cursor) params.set('cursor', cursor);
  return params;
}

export const searchCourses = (auth, filters, cursor, signal) =>
  apiRequest('/courses?' + courseQuery(filters, cursor), { ...auth, signal });

// 과목을 넣을 로드맵: 고른 로드맵, 없으면 대표 로드맵
export const targetRoadmap = (items, id) =>
  items?.find(m => m.id === id) ?? items?.find(m => m.isRepresentative) ?? items?.[0];

export const canAdd = result => result?.allowed === true &&
  Array.isArray(result.blockingIssues) && !result.blockingIssues.length && Array.isArray(result.warnings);

export function coursePlacement(auth, roadmapId, { courseId, termId, isRetake, recognizedTrackId }, save = false) {
  if (![roadmapId, courseId, termId].every(isRoadmapId)) throw new Error('과목과 대상 학기를 확인해 주세요.');
  const body = { termId, courseId, isRetake };
  if (save) {
    body.kind = 'COURSE';
    if (recognizedTrackId) body.recognizedTrackId = recognizedTrackId;
  }
  return apiRequest('/roadmaps/' + roadmapId + (save ? '/items' : '/plan-check'), {
    ...auth, method: 'POST', body: JSON.stringify(body),
  });
}
