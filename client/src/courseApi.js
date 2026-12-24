import { apiRequest, isRoadmapId } from './api.js';

export function courseQuery(filters, cursor) {
  const params = new URLSearchParams({ limit: '20' });
  for (const key of ['query', 'category', 'trackId', 'credits', 'termCode']) {
    const value = filters[key]?.trim();
    if (value) params.set(key, value);
  }
  if (cursor) params.set('cursor', cursor);
  return params;
}

export const searchCourses = (auth, filters, cursor, signal) =>
  apiRequest('/courses?' + courseQuery(filters, cursor), { ...auth, signal });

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
