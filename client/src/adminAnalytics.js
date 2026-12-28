import { todayText } from './academicEvents.js';
import { apiRequest, isRoadmapId } from './api.js';

export const gradeLevels = { 1: '1학년', 2: '2학년', 3: '3학년', 4: '4학년', ALUMNI: '졸업생' };

// 주소의 조건 중 올바른 학부 ID와 학년만 사용
export function analyticsFilters(params) {
  const filters = new URLSearchParams();
  if (isRoadmapId(params.get('departmentId'))) filters.set('departmentId', params.get('departmentId'));
  if (Object.hasOwn(gradeLevels, params.get('gradeLevel'))) filters.set('gradeLevel', params.get('gradeLevel'));
  return filters;
}

export const percent = (count, total) => total ? Math.round(count / total * 100) : 0;

export async function getAnalytics(query, options) {
  const data = await apiRequest('/admin/analytics' + (query ? '?' + query : ''), options);
  if (!data?.isHidden && !Array.isArray(data?.tracks)) throw new Error('집계 응답 형식을 확인해야 합니다.');
  return data;
}

// format: csv, xlsx. 화면에서 고른 조건 그대로 파일 요청
export const getAnalyticsFile = (query, format, options) =>
  apiRequest('/admin/analytics/export?format=' + format + (query ? '&' + query : ''), { ...options, blob: true });

export const analyticsFileName = (format, now) => 'pathfolio-집계-' + todayText(now).replaceAll('-', '') + '.' + format;
