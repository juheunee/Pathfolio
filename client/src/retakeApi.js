// 재수강 시뮬레이션(S-27, RESULT-03) API 호출과 화면용 계산. 서버 docs/API.md 7장
import { apiRequest, isRoadmapId } from './api.js';

export const getRetakeOptions = auth => apiRequest('/me/retake-options', auth);

// 화면의 선택 상태({ courseId: 예상 성적 또는 '' })를 서버 요청 배열로. 고르지 않은 과목은 빼고 과목 순서를 지킴
export function retakeRequest(items, selection) {
  return items
    .filter(item => isRoadmapId(item.courseId) && selection[item.courseId])
    .map(item => ({ courseId: item.courseId, expectedGrade: selection[item.courseId] }));
}

export function simulateRetakes(auth, retakes, signal) {
  if (!retakes.length) throw new Error('예상 성적을 고른 과목이 없습니다.');
  return apiRequest('/me/retake-simulation', {
    ...auth, signal, method: 'POST', body: JSON.stringify({ retakes }),
  });
}

// 평점 표시: 성적이 없으면 null 이 와서 '-'
export const gpaText = gpa => (typeof gpa === 'number' ? gpa.toFixed(2) : '-');

// 변화량 표시: +0.25, -0.13, 0.00
export function changeText(value, digits = 2) {
  if (typeof value !== 'number') return '-';
  const text = Math.abs(value).toFixed(digits);
  return value > 0 ? '+' + text : value < 0 ? '-' + text : text;
}
