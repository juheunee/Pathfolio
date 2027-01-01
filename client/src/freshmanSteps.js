import { NEW_ROADMAP_LINK } from './newRoadmap.js';

// 신입생 홈 첫 안내(UI 점검 3번): 트랙 정하기까지의 3단계
export const FRESHMAN_STEPS = [
  { to: '/recommend', title: '나에게 맞는 트랙 찾기', detail: '12문항 흥미 검사' },
  { to: '/tracks/compare', title: '트랙 조합 비교', detail: '과목 구성과 선배들의 직무' },
  { to: NEW_ROADMAP_LINK, title: '로드맵 만들기', detail: '4년 수강 계획' },
];
