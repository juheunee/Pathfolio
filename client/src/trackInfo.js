// 화면 표시용 학사 용어. 서버 데이터에 없는 2027학년도 명칭 변경(학교 공지 2027 학사구조 개편)만 여기 둔다
export const CATEGORY_LABELS = { MAJOR_BASIC: '전공기초', MAJOR_REQUIRED: '전공필수', MAJOR_ELECTIVE: '전공선택' };
export const CATEGORIES = Object.keys(CATEGORY_LABELS);
export const LIBERAL_LABELS = { LIBERAL_REQUIRED: '교양필수', LIBERAL_DISTRIBUTION: '선택필수교양', LIBERAL_GENERAL: '일반교양' };
export const LIBERAL_AREAS = ['인문학적 상상력', '사회과학적 상상력', '과학기술 상상력', '예술과 스포츠 상상력', '융합적 상상력'];
export const TERM_LABELS = { 1: '1학기', 2: '2학기', SUMMER: '여름', WINTER: '겨울', SANGSANG: '상상더학기' };

// 트랙 기준 권장 학년(책자에 표시가 없으면 null 이라 추측하지 않고 생략)
export const yearText = year => (Number.isInteger(year) && year >= 1 && year <= 4 ? `${year}학년 권장` : null);

// 과목 인정 정보: 이수 구분별 트랙 묶음. 권장 학년은 모든 트랙이 같으면 year 로 한 번만, 다르면 트랙 이름 옆에 표시
export function recognitionGroups(recognitions) {
  const years = new Set(recognitions.map(r => yearText(r.recommendedYear)));
  const trackText = r => (years.size > 1 && yearText(r.recommendedYear) ? `${r.trackName}(${yearText(r.recommendedYear)})` : r.trackName);
  return {
    year: years.size === 1 ? [...years][0] : null,
    groups: CATEGORIES.map(category => ({
      label: CATEGORY_LABELS[category],
      tracks: recognitions.filter(r => r.category === category).map(trackText).join(', '),
    })).filter(g => g.tracks),
  };
}

// 2027 개편 뒤 명칭과 적용 시점
export const RENAMED_2027 = {
  '디지털콘텐츠·가상현실트랙': '2027년 11월 트랙 선택부터 지능형실감미디어공학트랙',
  기계전자공학부: '2027학년도부터 전기전자공학부',
  ICT디자인학부: '2027학년도부터 AI융합디자인학부',
  디자인대학: '2027학년도부터 AI디자인대학',
};

// 컴퓨터공학부 트랙을 고르려면 B0 이상 받아야 하는 과목(학업이수가이드 37쪽, 23학번 이후)
export const TRACK_CONDITION = {
  MOBILE: '컴퓨터프로그래밍 B0 이상',
  BIGDATA: '컴퓨터프로그래밍 B0 이상',
  WEB: '웹프로그래밍기초 B0 이상',
  DCVR: '웹프로그래밍기초 B0 이상',
};

// 같은/다른 학부 조합 이름. 융합전공Ⅰ, 연계전공은 학교 제도 이름이라 조합 표시에 쓰지 않음
export function combinationLabel(sameDepartment, sameCollege) {
  if (sameDepartment) return '같은 학부 조합';
  return sameCollege ? '다른 학부 조합(같은 단과대학)' : '다른 학부 조합(다른 단과대학)';
}

// 한 해 안의 학기 순서(상상더학기는 여름방학 운영)
const TERM_ORDER = { 1: 1, SUMMER: 2, SANGSANG: 3, 2: 4, WINTER: 5 };
const byTerm = (a, b) => a.academicYear - b.academicYear || TERM_ORDER[a.termCode] - TERM_ORDER[b.termCode];

// 개설 학기 표시. 해마다 같은 패턴 행이 있으면 그것을, 없으면 책자 기록을 학기 종류와 기간으로 줄여 보여 줌. 기간은 withPeriod 가 false 면 생략
export const offeredText = (offeredTerms, withPeriod = true) => {
  const pattern = offeredTerms.filter(o => o.academicYear == null).map(o => TERM_LABELS[o.termCode]);
  if (pattern.length) return `매년 ${pattern.join(', ')}`;
  const records = offeredTerms.filter(o => o.academicYear != null).sort(byTerm);
  if (!records.length) return '확인 필요';
  const label = o => `${o.academicYear}-${TERM_LABELS[o.termCode]}`;
  if (records.length === 1) return `${label(records[0])} 개설`;
  const kinds = [...new Set(records.map(o => o.termCode))].sort((a, b) => TERM_ORDER[a] - TERM_ORDER[b]);
  const kindText = `${kinds.map(k => TERM_LABELS[k].replace('학기', '')).join(', ')}학기`;
  return withPeriod ? `${kindText} 개설 기록(${label(records[0])}~${label(records.at(-1))})` : kindText;
};
