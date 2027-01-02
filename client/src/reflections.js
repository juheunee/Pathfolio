import { apiRequest } from './api.js';
import { semesters } from './academicRecords.js';

const order = ['1', 'SUMMER', 'SANGSANG', '2', 'WINTER'];
export const ratings = ['매우 아쉬워요', '아쉬워요', '보통이에요', '만족해요', '매우 만족해요'];
export const limit = 500;
export const emptyDraft = { satisfaction: null, wentWell: '', nextChange: '' };

export function reflectionBody({ satisfaction, wentWell, nextChange }) {
  if (!Number.isInteger(satisfaction) || satisfaction < 1 || satisfaction > 5)
    throw new Error('만족도를 선택해 주세요.');
  for (const text of [wentWell, nextChange]) {
    if (typeof text !== 'string' || !text.trim() || text.trim().length > limit)
      throw new Error('잘된 점과 바꿀 점을 각각 1~500자로 입력해 주세요.');
  }
  return { satisfaction, wentWell: wentWell.trim(), nextChange: nextChange.trim() };
}

// 종강·성적 반영 여부는 개별 성적의 존재로 추정하지 않는다.
export function reflectionTerms(data, rows, activities) {
  const keys = new Set();
  return data.items.map(term => {
    const { academicYear, termCode, reflection, resultsPosted, canWrite } = term;
    const key = academicYear + '/' + termCode;
    if (!Number.isInteger(academicYear) || !order.includes(termCode) || keys.has(key) ||
        typeof resultsPosted !== 'boolean' || typeof canWrite !== 'boolean' || reflection === undefined)
      throw new Error('학기별 회고 응답을 확인할 수 없습니다.');
    keys.add(key);
    if (reflection !== null) reflectionBody(reflection);
    const results = new Map(term.recordResults.map(r => [r.recordId, r.status]));
    const courses = rows.filter(r => r.takenYear === academicYear && r.termCode === termCode);
    const credits = courses.length && courses.every(r => r.gradeLetter != null && Number.isFinite(r.earnedCredits))
      ? courses.reduce((sum, r) => sum + r.earnedCredits, 0) : null;
    return {
      ...term, key, label: academicYear + '학년도 ' + semesters[termCode],
      writable: canWrite && resultsPosted,
      courses: courses.map(r => ({ ...r, outcome: results.get(r.id) })), credits,
      activities: activities?.filter(r => r.earnedYear === academicYear && r.termCode === termCode),
    };
  }).sort((a, b) => b.academicYear - a.academicYear || order.indexOf(b.termCode) - order.indexOf(a.termCode));
}

export function reflectionState(term) {
  if (term.reflection) return '작성 완료';
  if (!term.resultsPosted) return '결과 미확정';
  return term.writable ? '미작성' : '작성 불가';
}

// 회고를 쓴 학기 중 가장 최근 학기의 '다음 학기에 바꿀 점'
export function lastNextChange(items) {
  return items.filter(term => term.reflection).sort((a, b) => a.academicYear - b.academicYear
    || order.indexOf(a.termCode) - order.indexOf(b.termCode)).at(-1)?.reflection.nextChange ?? null;
}

export const getReflections = (auth, signal) => apiRequest('/me/reflections', { ...auth, signal });

export function saveReflection(auth, term, draft) {
  if (!term.writable) throw new Error('작성할 수 없는 학기입니다.');
  return apiRequest('/me/reflections/' + term.key, {
    ...auth, method: 'PUT', body: JSON.stringify(reflectionBody(draft)),
  });
}
