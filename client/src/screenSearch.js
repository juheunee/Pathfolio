// 상단 화면 검색(12/30 회의 수정 사항 22번): 화면 이름이나 비슷한 말로 찾아 바로 이동한다.
// keywords 는 학생이 메뉴 이름 대신 떠올릴 만한 말.
const STUDENT_SCREENS = [
  { label: '홈', group: '', to: '/', keywords: ['처음', '메인'] },
  { label: '학과 둘러보기', group: '트랙 탐색', to: '/explore/departments', keywords: ['학과', '학부', '트랙 소개', '트랙 분석'] },
  { label: '트랙 추천', group: '트랙 탐색', to: '/recommend', keywords: ['홀랜드', '적성', '흥미', '추천'] },
  { label: '트랙 조합 비교', group: '트랙 탐색', to: '/tracks/compare', keywords: ['트랙 비교', '조합', '비교', '로드맵 만들기'] },
  { label: '트랙 변경', group: '트랙 탐색', to: '/track-change', keywords: ['트랙 바꾸기', '트랙 변경 시뮬레이션'], studentOnly: true },
  { label: '로드맵 목록', group: '내 로드맵', to: '/roadmaps', keywords: ['내 로드맵', '로드맵 만들기', '대표 로드맵', '공개 범위'] },
  { label: '학업 현황', group: '내 로드맵', to: '/academic', keywords: ['성적', '이수 내역', '취득 학점', '비교과', '학기 회고'] },
  { label: '졸업 시뮬레이션', group: '내 로드맵', to: '/graduation', keywords: ['졸업', '졸업 요건', '졸업 가능', '인정 트랙'] },
  { label: '재수강', group: '내 로드맵', to: '/retake', keywords: ['재수강 시뮬레이션', '평점', '학점 올리기'], studentOnly: true },
  { label: '교과목', group: '', to: '/courses', keywords: ['과목', '과목 검색', '강의', '수업'] },
  { label: '공개 로드맵', group: '', to: '/public/roadmaps', keywords: ['다른 사람 로드맵', '선배 로드맵', '졸업생 사례', '가져오기', '추천 로드맵'] },
  { label: '게시판', group: '커뮤니티', to: '/community', keywords: ['커뮤니티', '글쓰기', '질문'] },
  { label: '친구', group: '커뮤니티', to: '/community/friends', keywords: ['친구 추가', '친구 로드맵', '친구 관리'] },
  { label: '시간표', group: '커뮤니티', to: '/community/friends/timetable', keywords: ['공강', '시간표 비교', '시간표 공유'] },
];
const ADMIN_SCREENS = [
  { label: '관리자 홈', group: '', to: '/admin', keywords: ['집계', '내려받기', 'CSV', '엑셀', '통계'] },
  { label: '추천 로드맵 관리', group: '', to: '/admin/roadmaps', keywords: ['추천', '로드맵'] },
  { label: '학사일정 관리', group: '', to: '/admin/schedule', keywords: ['학사일정', '일정', '일정 등록'] },
  { label: '신고 관리', group: '', to: '/admin/reports', keywords: ['신고', '숨김', '작성 제한'] },
];

const normalize = text => String(text ?? '').toLowerCase().replace(/[\s·・\-_/]/g, '');

export function screensFor(role) {
  if (role === 'ADMIN') return ADMIN_SCREENS;
  return STUDENT_SCREENS.filter(s => !(role === 'ALUMNI' && s.studentOnly));
}

// 이름이 검색어로 시작하는 화면 → 이름에 들어 있는 화면 → 비슷한 말이 맞는 화면 순서
export function searchScreens(query, role, limit = 6) {
  const q = normalize(query);
  if (!q) return [];
  const rank = screen => {
    const label = normalize(screen.label);
    if (label.startsWith(q)) return 0;
    if (label.includes(q)) return 1;
    if (screen.keywords.some(k => normalize(k).includes(q) || q.includes(normalize(k)))) return 2;
    return null;
  };
  return screensFor(role)
    .map((screen, order) => ({ screen, order, score: rank(screen) }))
    .filter(r => r.score !== null)
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .slice(0, limit)
    .map(({ screen }) => ({ label: screen.label, group: screen.group, to: screen.to }));
}
