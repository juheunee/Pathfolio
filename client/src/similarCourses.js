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

// 내 트랙에서 어떻게 인정되는지. 두 트랙의 이수 구분이 같으면 "전공선택"만, 아니면 "전공필수(웹공학트랙)"처럼 트랙도 표시
export const recognitionText = recognitions => recognitions.length > 1 && new Set(recognitions.map(r => r.category)).size === 1
  ? CATEGORY_LABELS[recognitions[0].category]
  : recognitions.map(r => `${CATEGORY_LABELS[r.category]}(${r.track.name})`).join(', ');

// 권장 학년. 두 트랙이 다르면 낮은 학년부터 모두 표시하고, 없으면 빈 문자열
export const gradeText = recognitions => [...new Set(recognitions.map(r => r.recommendedYear).filter(Boolean))]
  .sort().map(year => year + '학년').join(', ');

// 추천 기준 설명(제목의 풍선)
export const basisText = ({ peerCount }) =>
  `이수 과목이 비슷한 학생 ${peerCount}명이 많이 들은 과목 중, 아직 듣지도 계획하지도 않은 과목이에요. 수강 전에 개설 여부와 선수과목을 확인해 주세요.`;
