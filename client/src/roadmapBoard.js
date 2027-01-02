// 개설 이력과 달리 로드맵 API에서는 상상더학기가 겨울 뒤에 온다.
const order = ['1', 'SUMMER', '2', 'WINTER', 'SANGSANG'];
const kinds = new Map([
  ['COURSE', '교과'], ['EXTRACURRICULAR', '비교과'],
  ['ACADEMIC_PROGRAM', '학사제도'], ['EXTERNAL', '교외활동'],
]);

export const itemLabel = kind => kinds.get(kind) ?? '유형 확인 필요';
const validId = id => typeof id === 'string' && /^[1-9]\d*$/.test(id);

export function courseCredits(items) {
  const courses = items.filter(item => item.kind === 'COURSE');
  if (courses.some(item => !Number.isFinite(item.credits) || item.credits < 0)) return null;
  return courses.reduce((sum, item) => sum + item.credits, 0);
}

const termRank = (planYear, termCode) => {
  const index = order.indexOf(termCode);
  return [1, 2, 3, 4].includes(planYear) && index >= 0 ? planYear * 10 + index : null;
};

// 공식 교과 원장(EARNED) 기준으로만 이수 완료 학기를 판정한다.
// 계획 완료(isCompleted), 비어 있거나 교과가 없는 학기, 재수강 계획(isRetake), 현재·미래 학기, 원장 미조회 상태는 접지 않는다.
export function isCompletedTerm(term, records, currentTerm = null) {
  if (!term || term.incomplete || !Array.isArray(term.items) || !(records instanceof Map) || records.size === 0) return false;
  const courses = term.items.filter(item => item.kind === 'COURSE');
  if (courses.length === 0) return false;
  const currentRank = currentTerm ? termRank(currentTerm.planYear, currentTerm.termCode) : null;
  const rank = termRank(term.planYear, term.termCode);
  if (currentRank !== null && (rank === null || rank >= currentRank)) return false;
  return courses.every(item => item.isRetake !== true && records.get(item.courseId)?.status === 'EARNED');
}

// 현재 학기 다음의 정규 학기. 4학년 2학기 다음은 없음
export function nextRegularTerm(currentTerm) {
  if (!currentTerm) return null;
  const { planYear, termCode } = currentTerm;
  if (termCode === '1' || termCode === 'SUMMER') return { planYear, termCode: '2' };
  return planYear < 4 ? { planYear: planYear + 1, termCode: '1' } : null;
}

export function summarizeTerm(term, records = null, currentTerm = null) {
  if (!term) {
    return {
      totalCount: 0, courseCount: 0, activityCount: 0, credits: 0,
      isCompleted: false, isCurrent: false,
    };
  }
  const items = Array.isArray(term.items) ? term.items : [];
  const courses = items.filter(item => item.kind === 'COURSE');
  const currentRank = currentTerm ? termRank(currentTerm.planYear, currentTerm.termCode) : null;
  const rank = termRank(term.planYear, term.termCode);
  const hasInProgress = records instanceof Map && courses.some(item => {
    const status = records.get(item.courseId)?.status;
    return status === 'IN_PROGRESS' || status === 'RETAKING';
  });
  return {
    totalCount: items.length,
    courseCount: courses.length,
    activityCount: items.length - courses.length,
    credits: term.incomplete ? null : courseCredits(items),
    isCompleted: isCompletedTerm(term, records, currentTerm),
    isCurrent: currentRank !== null ? rank === currentRank : hasInProgress,
  };
}

export function termSummaryText(summary, incomplete = false) {
  if (incomplete) return `카드 ${summary.totalCount}개, 합계 확인 필요`;
  if (summary.totalCount === 0) return '';
  const parts = [];
  if (summary.courseCount > 0) {
    const creditText = summary.credits === null ? '학점 확인 필요' : `${summary.credits}학점`;
    parts.push(`교과 ${summary.courseCount}과목, ${creditText}`);
  }
  if (summary.activityCount > 0) parts.push(`기타 활동 ${summary.activityCount}개`);
  return parts.join(', ');
}

export function summarizeYear(columns, records = null, currentTerm = null) {
  const slots = columns.flat();
  const summaries = slots.map(slot => ({ slot, summary: summarizeTerm(slot.term, records, currentTerm) }));
  const hasCurrent = summaries.some(({ summary }) => summary.isCurrent);
  const regularPresent = summaries.filter(({ slot }) => slot.regular).every(({ slot }) => slot.term && !slot.term.incomplete);
  const terms = summaries.filter(({ slot }) => slot.term);
  const allCompleted = regularPresent && terms.length > 0 && terms.every(({ summary }) => summary.isCompleted);
  return { hasCurrent, allCompleted };
}

export function isTermCollapsed(termId, summary, overrides = {}, enabled = true) {
  if (!enabled || !termId) return false;
  if (Object.hasOwn(overrides, termId)) return overrides[termId];
  return summary?.isCompleted === true;
}

export function findItemTermId(terms, itemId) {
  if (!itemId || !Array.isArray(terms)) return null;
  return terms.find(t => Array.isArray(t?.items) && t.items.some(i => i?.id === itemId))?.id ?? null;
}

export function expandTerm(overrides, termId) {
  if (!termId || overrides[termId] === false) return overrides;
  return { ...overrides, [termId]: false };
}

export function buildBoard(terms) {
  const slots = new Map();
  const termIds = new Set();
  const itemIds = new Set();
  const issues = new Set();

  for (const term of terms) {
    if (!validId(term?.id) || ![1, 2, 3, 4].includes(term.planYear) || !order.includes(term.termCode)) {
      issues.add('학기 정보가 올바르지 않아 표시하지 못한 학기가 있습니다.');
      continue;
    }
    const slot = term.planYear + '-' + term.termCode;
    if (slots.has(slot) || termIds.has(term.id)) {
      issues.add('중복된 학기 정보가 있습니다.');
      continue;
    }
    termIds.add(term.id);
    const items = [];
    let incomplete = !Array.isArray(term.items);
    for (const item of Array.isArray(term.items) ? term.items : []) {
      if (!validId(item?.id) || item.termId !== term.id || itemIds.has(item.id)) {
        incomplete = true;
        continue;
      }
      itemIds.add(item.id);
      items.push(item);
    }
    if (incomplete) issues.add('카드 누락, 중복 또는 소속 학기 불일치로 일부 합계를 확인할 수 없습니다.');
    const rank = item => Number.isInteger(item.sortOrder) ? item.sortOrder : Infinity;
    items.sort((a, b) => rank(a) - rank(b) || Number(a.id) - Number(b.id));
    slots.set(slot, { ...term, items, incomplete });
  }

  const years = [1, 2, 3, 4].map(year => {
    const columns = [[], []];
    for (const code of order) {
      const term = slots.get(year + '-' + code);
      const regular = code === '1' || code === '2';
      if (!term && !regular) continue;
      // 누락된 정규학기는 화면에만 자리를 남기고 ID를 만들지 않는다.
      columns[code === '1' || code === 'SUMMER' ? 0 : 1].push({ code, regular, term });
    }
    return { year, columns };
  });
  return { years, issues: [...issues] };
}
