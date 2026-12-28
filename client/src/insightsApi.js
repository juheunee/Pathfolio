// 인기 희망 직무(SHARE-04), 선배 마일스톤 추천(ROAD-04) API 호출과 화면용 정리
import { apiRequest, isRoadmapId } from './api.js';
import { savePlan } from './roadmapPlans.js';

export function getPopularJobs(auth, { trackId, otherTrackId } = {}) {
  const params = new URLSearchParams();
  if (isRoadmapId(trackId)) params.set('trackId', trackId);
  if (isRoadmapId(trackId) && isRoadmapId(otherTrackId)) params.set('otherTrackId', otherTrackId);
  const query = params.toString();
  return apiRequest('/explore/popular-jobs' + (query ? '?' + query : ''), auth);
}

export function getMilestoneSuggestions(auth, jobId) {
  return apiRequest('/explore/milestone-suggestions?jobId=' + encodeURIComponent(jobId), auth);
}

// 내 로드맵에 이미 있는 마일스톤(같은 종류·제목)은 추천에서 뺌
export function withoutExisting(items, goals) {
  const have = new Set((goals ?? []).map(g => g.kind + '\u0000' + g.title.trim()));
  return (items ?? []).filter(m => !have.has(m.kind + '\u0000' + m.title.trim()));
}

// 추천 마일스톤을 내 로드맵에 추가(기존 마일스톤 저장 API 그대로)
export function addSuggestion(auth, roadmapId, m) {
  return savePlan(auth, roadmapId, 'milestones', null, { yearAfterGraduation: m.yearAfterGraduation, kind: m.kind, title: m.title });
}

// 표본 부족 안내 문구. 개인을 알아볼 수 없게 실제 수는 보여 주지 않음. counter 는 '개' 또는 '명'
export const hiddenText = (min, label, counter) => `아직 ${label}이 ${min}${counter}보다 적어 자료가 부족해요.`;
