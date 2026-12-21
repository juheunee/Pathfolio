import { apiRequest, isRoadmapId } from './api.js';

export const extraTerms = { SUMMER: '여름 계절학기', WINTER: '겨울 계절학기', SANGSANG: '상상더학기' };
export const goalKinds = {
  EMPLOYMENT: '취업', GRAD_SCHOOL: '대학원 진학', CERTIFICATE: '자격증',
  EXAM: '시험', JOB_CHANGE: '이직', OTHER: '기타',
};
export const careerYears = [1, 2, 3, 4, 5];

export function termOptions(terms, year) {
  const used = new Set(terms.filter(t => t.planYear === year).map(t => t.termCode));
  return Object.entries(extraTerms).map(([code, label]) => ({ code, label, disabled: used.has(code) }));
}

export function canRemoveTerm(term) {
  return Object.hasOwn(extraTerms, term.termCode) && !term.incomplete &&
    Array.isArray(term.items) && term.items.length === 0;
}

export function byCareerYear(goals, year) {
  return goals.filter(g => g.yearAfterGraduation === year)
    .sort((a, b) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id));
}

export function goalChanges(draft, goal) {
  const { yearAfterGraduation, kind } = draft;
  const title = draft.title.trim();
  const memo = draft.memo.trim() ? draft.memo : null;
  if (!careerYears.includes(yearAfterGraduation) || !Object.hasOwn(goalKinds, kind) ||
      !title || title.length > 200 || draft.memo.length > 500) return null;
  const body = { yearAfterGraduation, kind, title, memo };
  return Object.fromEntries(Object.entries(body).filter(([key, value]) =>
    goal ? goal[key] !== value : value !== null));
}

export function savePlan(auth, roadmapId, resource, id, body) {
  if (!isRoadmapId(roadmapId) || (id != null && !isRoadmapId(id)) ||
      !['terms', 'milestones'].includes(resource)) throw new Error('계획 주소를 확인해 주세요.');
  if (!body && !id) throw new Error('삭제할 계획을 확인해 주세요.');
  if (body && !Object.keys(body).length) throw new Error('변경된 내용이 없습니다.');
  const path = '/roadmaps/' + roadmapId + '/' + resource + (id ? '/' + id : '');
  return apiRequest(path, {
    ...auth, method: !body ? 'DELETE' : id ? 'PATCH' : 'POST',
    body: body ? JSON.stringify(body) : undefined,
  });
}
