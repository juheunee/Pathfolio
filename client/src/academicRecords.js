import { CATEGORY_LABELS, TERM_LABELS } from './trackInfo.js';

export const categories = {
  ...CATEGORY_LABELS, LIBERAL_REQUIRED: '교양필수', LIBERAL_DISTRIBUTION: '선택필수교양',
  LIBERAL_GENERAL: '교양 자율선택', GENERAL_ELECTIVE: '일반선택',
};
export const statusLabels = {
  EARNED: '이수 완료', IN_PROGRESS: '수강 중', RETAKING: '재수강 중', FAILED: '미이수',
};
export const semesters = { ...TERM_LABELS, SUMMER: '여름 계절학기', WINTER: '겨울 계절학기' };
const order = ['1', 'SUMMER', 'SANGSANG', '2', 'WINTER'];

export const amount = (value, unit = '') => Number.isFinite(value) ? value.toLocaleString('ko-KR') + unit : '—';

export function academicView({ items, courses }) {
  if (!Array.isArray(items) || !Array.isArray(courses)) throw new Error('교과 이수 내역을 표시할 수 없습니다.');
  const current = new Map(courses.map(c => [c.courseId, c]));
  const ids = new Set(items.map(item => item.course?.id));
  const complete = ids.size === current.size && current.size === courses.length &&
    courses.every(c => c.courseId && ids.has(c.courseId) && Object.hasOwn(statusLabels, c.status));
  const count = status => courses.filter(c => c.status === status).length;
  // 수강 이력은 그대로 두고 서버가 과목별로 확정한 학점만 한 번씩 집계한다.
  const summary = complete ? {
    credits: courses.every(c => Number.isFinite(c.earnedCredits))
      ? courses.reduce((sum, c) => sum + c.earnedCredits, 0) : null,
    earned: count('EARNED'), taking: count('IN_PROGRESS'), retaking: count('RETAKING'),
  } : null;
  const rows = items.map(item => ({ ...item, current: current.get(item.course?.id) }))
    .sort((a, b) => b.takenYear - a.takenYear || order.indexOf(b.termCode) - order.indexOf(a.termCode));
  return { rows, summary, sample: items.some(i => i.isSample) };
}

export function filterRecords(rows, filters) {
  const query = filters.query?.trim().toLowerCase();
  return rows.filter(row =>
    (!query || [row.course?.name, row.course?.code].some(s => s?.toLowerCase().includes(query))) &&
    (!filters.year || String(row.takenYear) === filters.year) &&
    (!filters.term || row.termCode === filters.term) &&
    (!filters.category || row.recordCategory === filters.category) &&
    (!filters.status || row.current?.status === filters.status));
}

export function activityView({ items, recognized }) {
  if (!Array.isArray(items) || !recognized || !Array.isArray(recognized.terms) ||
      !recognized.byCategory || typeof recognized.byCategory !== 'object' || Array.isArray(recognized.byCategory))
    throw new Error('비교과 활동 내역을 표시할 수 없습니다.');
  return { items, points: recognized, sample: items.some(i => i.isSample) };
}
