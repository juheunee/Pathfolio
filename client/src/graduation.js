export function unit(key) {
  if (key === 'LIBERAL_AREAS') return '영역';
  if (key === 'EXTRACURRICULAR_POINTS') return '포인트';
  return '학점';
}

export function status(actual, planned) {
  if (actual === true && planned === true) return '현재 충족';
  if (planned === true) return '계획 시 충족';
  if (planned === false) return '추가 계획 필요';
  return '판단 보류';
}

export function creditSummary(progress, simulation) {
  const total = (simulation?.requirements ?? progress?.creditsByCategory)?.find(row => row.key === 'TOTAL_CREDITS');
  // 적용 기준이 없으면 서버가 총계에 넣은 기본값 0은 취득 정보가 아니다.
  if (!total) return null;
  const { required, actual, withPlan } = total;
  const scale = Math.max(required, withPlan, actual);
  return {
    actual, required, withPlan,
    remaining: Number.isFinite(required) && Number.isFinite(withPlan) ? Math.max(0, required - withPlan) : null,
    segments: [actual, progress?.inProgressCredits, progress?.plannedCredits].map(value =>
      scale > 0 && Number.isFinite(value) ? Math.max(0, Math.min(100, value / scale * 100)) : 0),
  };
}

export function pointAdvice(guide) {
  if (!guide) return null;
  return guide.achievable ? '현재 계산 기준으로 달성 가능해요.'
    : '남은 학기만으로는 부족할 수 있어요. 인정 기준을 학교에 확인해 주세요.';
}

export function courseLabel(course) {
  return course.isIppOnly ? 'IPP 참여 학생용' : null;
}

export function selectedRoadmap(items, id) {
  return id === null ? items.find(item => item.isRepresentative) ?? items[0] : items.find(item => item.id === id);
}

export function validReport(path, data) {
  if (!data || path.split('/')[2] !== data.roadmapId) return false;
  if (path.endsWith('/progress')) {
    return Array.isArray(data.creditsByCategory) && Array.isArray(data.extracurricular?.byCategory)
      && !!data.roadmapCompletion;
  }
  return ['requirements', 'missingCredits', 'missingCourses', 'tracks', 'plannedAssignments', 'convertedToGeneralElective']
    .every(key => Array.isArray(data[key]));
}

// "계획 반영"에 마우스를 올리면 뜨는 설명
export const WITH_PLAN_HELP = '수강 중인 과목과 로드맵의 남은 계획까지 모두 마쳤을 때의 학점이에요.';

// 졸업 판정 배지(TODO-02). 서버의 eligibleActual·eligibleWithPlan 값만 옮기고 화면에서 다시 계산하지 않는다.
// 학점·교양·비교과 계산 요건 기준이라 캡스톤디자인·산학협력·트랙 졸업심사는 들어 있지 않다.
export function verdictBadge(simulation, basis) {
  if (!basis || !simulation) return { label: '판단 보류', tone: 'hold' };
  if (simulation.eligibleActual === true) return { label: '졸업 가능', tone: 'pass' };
  if (simulation.eligibleWithPlan === true) return { label: '계획대로면 졸업 가능', tone: 'plan' };
  if (simulation.eligibleWithPlan === false) return { label: '졸업 불가', tone: 'fail' };
  return { label: '판단 보류', tone: 'hold' };
}

// 배지 아래 한 줄(UI 점검 9번). 배지가 판정을, 이 줄은 "그래서 무엇을 하면 되는지"를 말해 같은 말을 두 번 하지 않음
// inProgressCredits: 지금 수강 중인 학점(학업 진행률 응답). 계획 반영 학점에는 수강 중 과목도 들어 있어 따로 밝힘
export function verdictHeadline(simulation, basis, inProgressCredits = 0) {
  if (!basis) return '입학년도에 맞는 기준이 없어 판단을 보류합니다';
  if (!simulation) return '학점 진행 현황';
  const total = simulation.requirements?.find(r => r.key === 'TOTAL_CREDITS');
  const missing = simulation.missingCredits?.length ?? 0;
  if (simulation.eligibleActual === true) return '지금까지 들은 과목만으로 계산 대상 요건을 모두 채웠어요';
  if (simulation.eligibleWithPlan === true) {
    const planned = total && total.withPlan != null && total.actual != null ? total.withPlan - total.actual : null;
    if (!(planned > 0)) return '로드맵의 남은 계획대로 들으면 돼요';
    return inProgressCredits > 0
      ? `수강 중인 ${inProgressCredits}학점을 포함해 ${planned}학점을 들으면 돼요`
      : `앞으로 ${planned}학점을 들으면 돼요`;
  }
  if (simulation.eligibleWithPlan === false) return `계획을 반영해도 부족한 요건이 ${missing}개 있어요`;
  return '판단에 필요한 정보가 부족해요';
}

// 컴퓨터공학부 트랙 코드(시드 tracks 의 department 가 '컴퓨터공학부'인 트랙)
const CSE_TRACK_CODES = new Set(['MOBILE', 'WEB', 'BIGDATA', 'DCVR']);

// 학점 외 졸업 요건 안내(이슈 #71 ④). 자동 판정은 하지 않고 적용 대상만 알린다.
// 캡스톤디자인은 입학 학번 기준이라 학번을 알면 대상 여부를 표시하고,
// 산학협력은 졸업 시점 기준이라 학번만으로 정하지 않고 확인 필요로 둔다.
export function extraRequirements(trackCodes, admissionYear) {
  if (!trackCodes.some(code => CSE_TRACK_CODES.has(code))) return [];
  const known = Number.isInteger(admissionYear);
  return [
    {
      key: 'CAPSTONE', title: '캡스톤디자인 수강', target: '컴퓨터공학부 17학번 이후',
      applies: !known ? '학번 정보 없음 · 확인 필요' : admissionYear >= 2017 ? `${admissionYear}학번 · 적용 대상` : `${admissionYear}학번 · 적용 대상 아님`,
    },
    {
      key: 'INDUSTRY_PROJECT', title: '산학협력 프로젝트', target: '컴퓨터공학부 2028년 2월 졸업예정자부터',
      applies: '졸업 시점 기준 · 확인 필요',
    },
  ];
}
