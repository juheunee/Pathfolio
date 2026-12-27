// 유사 이수 학생 과목 추천(RECO-02) API 호출과 화면용 문구. 서버 docs/API.md 7-1
import { apiRequest } from './api.js';
import { CATEGORY_LABELS } from './trackInfo.js';

export const getSimilarCourses = auth => apiRequest('/me/similar-courses', auth);

// 결과가 없을 때 이유 문구. reason 이 null 이고 과목이 없으면 겹치는 과목이 없는 경우
export function emptyText(data) {
  if (data.reason === 'FEW_COURSES') return `이수 과목이 ${data.minMyCourses}개 이상이면 비슷한 학생들과 비교해 추천해요.`;
  if (data.reason === 'FEW_PEERS') return `비교할 비슷한 학생이 ${data.minPeers}명 미만이라 추천을 보여주지 않아요.`;
  if (data.items.length) return null;
  return data.plannedExcluded
    ? '비슷한 학생들이 많이 들은 과목은 이미 대표 로드맵에 다 담았어요.'
    : '비슷한 학생들이 공통으로 들은 새 과목이 없어요.';
}

// "모바일소프트웨어 전공선택 · 3학년 권장" 처럼 내 트랙에서 어떻게 인정되는지. 인정 규칙이 없으면 빈 문자열
export const recognitionText = recognitions => recognitions
  .map(r => [r.track.name, CATEGORY_LABELS[r.category] ?? r.category].filter(Boolean).join(' ')
    + (r.recommendedYear ? ` · ${r.recommendedYear}학년 권장` : ''))
  .join(', ');

// 대표 로드맵에 이미 담아서 뺀 과목 수 안내. 없으면 빈 문자열
export const plannedText = count => (count ? `대표 로드맵에 이미 담은 ${count}과목은 뺐어요.` : '');
