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
