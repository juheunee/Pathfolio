import { trackChangeBlock } from './trackChangeApi.js';

// 상단 화면 검색(12/30 회의 수정 사항 22번): 화면 이름이나 비슷한 말로 찾아 바로 이동한다.
// keywords 는 학생이 메뉴 이름 대신 떠올릴 만한 말.
const STUDENT_SCREENS = [
  { label: '홈', group: '', to: '/', keywords: ['처음', '메인', '학사일정', '다가오는 일정'] },
  { label: '학과 둘러보기', group: '트랙 탐색', to: '/explore/departments', keywords: ['학과', '학부', '트랙 소개', '트랙 분석'] },
  { label: '트랙 추천', group: '트랙 탐색', to: '/recommend', keywords: ['홀랜드', '적성', '흥미', '추천'] },
  { label: '트랙 조합 비교', group: '트랙 탐색', to: '/tracks/compare', keywords: ['트랙 비교', '조합', '비교', '희망 직무', '인기 직무'] },
  { label: '트랙 변경', group: '트랙 탐색', to: '/track-change', keywords: ['트랙 바꾸기', '트랙 변경 시뮬레이션'] },
  { label: '로드맵 목록', group: '내 로드맵', to: '/roadmaps', keywords: ['내 로드맵', '새 로드맵 만들기', '로드맵 편집', '대표 로드맵', '공개 범위'] },
  { label: '학업 현황', group: '내 로드맵', to: '/academic', keywords: ['성적', '이수 내역', '취득 학점', '비교과', '학기 회고'] },
  { label: '졸업 시뮬레이션', group: '내 로드맵', to: '/graduation', keywords: ['졸업', '졸업 요건', '졸업 가능', '인정 트랙'] },
  { label: '재수강', group: '내 로드맵', to: '/retake', keywords: ['재수강 시뮬레이션', '평점', '학점 올리기'] },
  { label: '교과목', group: '', to: '/courses', keywords: ['과목', '과목 검색', '강의', '수업'] },
  { label: '공개 로드맵', group: '', to: '/public/roadmaps', keywords: ['다른 사람 로드맵', '선배 로드맵', '졸업생 사례', '가져오기', '추천 로드맵'] },
  { label: '게시판', group: '커뮤니티', to: '/community', keywords: ['커뮤니티', '글쓰기', '질문'] },
  { label: '친구', group: '커뮤니티', to: '/community/friends', keywords: ['친구 추가', '친구 로드맵', '친구 관리'] },
  { label: '시간표', group: '커뮤니티', to: '/community/friends/timetable', keywords: ['공강', '친구 시간표', '시간표 비교', '시간표 공유'] },
  { label: '마이페이지', group: '', to: '/mypage', keywords: ['내 정보', '학적', '실제 트랙', '이용 정지', '소명'] },
];
const ADMIN_SCREENS = [
  { label: '관리자 홈', group: '', to: '/admin', keywords: ['집계', '내려받기', 'CSV', '엑셀', '통계'] },
  { label: '추천 로드맵 관리', group: '', to: '/admin/roadmaps', keywords: ['추천', '로드맵'] },
  { label: '학사일정 관리', group: '', to: '/admin/schedule', keywords: ['학사일정', '일정', '일정 등록'] },
  { label: '신고 관리', group: '', to: '/admin/reports', keywords: ['신고', '숨김', '작성 제한'] },
];

const normalize = text => String(text ?? '').toLowerCase().replace(/[\s·・\-_/]/g, '');

// 학적에 해당하지 않아 메뉴와 화면 검색에서 숨기는 화면. 주소로 들어오면 화면이 이유를 안내
export const hiddenScreens = profile => [
  trackChangeBlock(profile) && '/track-change',
  profile.role !== 'STUDENT' && '/retake',
].filter(Boolean);

export function screensFor(profile) {
  if (profile.role === 'ADMIN') return ADMIN_SCREENS;
  const hidden = hiddenScreens(profile);
  return STUDENT_SCREENS.filter(s => !hidden.includes(s.to));
}

// 순서: 이름이 검색어로 시작 → 이름에 들어 있음 → 비슷한 말에 검색어가 들어 있음
// → 검색어 안에 비슷한 말이 들어 있음(더 길게 맞은 화면 먼저). 예: "비교과"는 "비교"보다 "비교과"가 맞는 학업 현황이 먼저
export function searchScreens(query, profile, limit = 6) {
  const q = normalize(query);
  if (!q) return [];
  const rank = screen => {
    const label = normalize(screen.label);
    if (label.startsWith(q)) return { score: 0, length: 0 };
    if (label.includes(q)) return { score: 1, length: 0 };
    const keys = screen.keywords.map(normalize);
    if (keys.some(k => k.includes(q))) return { score: 2, length: 0 };
    const inside = keys.filter(k => q.includes(k)).map(k => k.length);
    if (inside.length) return { score: 3, length: Math.max(...inside) };
    return null;
  };
  return screensFor(profile)
    .map((screen, order) => ({ screen, order, rank: rank(screen) }))
    .filter(r => r.rank !== null)
    .sort((a, b) => a.rank.score - b.rank.score || b.rank.length - a.rank.length || a.order - b.order)
    .slice(0, limit)
    .map(({ screen }) => ({ label: screen.label, group: screen.group, to: screen.to }));
}
