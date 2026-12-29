import { statusLabels } from './academicRecords.js';
import { CATEGORY_LABELS, LIBERAL_LABELS, TERM_LABELS, offeredText, recognitionGroups, yearText } from './trackInfo.js';

export function activeFilters(filters, tracks) {
  const { query, category, trackId, liberalArea, credits, termCode } = filters;
  return [
    ['query', query?.trim()],
    ['trackId', tracks.find(t => t.id === trackId)?.name],
    ['category', CATEGORY_LABELS[category] || LIBERAL_LABELS[category]],
    ['liberalArea', liberalArea],
    ['credits', credits && credits + '학점'],
    ['termCode', TERM_LABELS[termCode]],
  ].filter(([, label]) => label);
}

export function courseSummary(course, trackId) {
  const rules = course.recognitions || [];
  const selected = trackId ? rules.find(r => r.trackId != null && String(r.trackId) === String(trackId)) : null;
  const { groups, year } = recognitionGroups(rules);
  const names = [...new Set(rules.map(r => r.trackName))];
  const primaryTrack = selected ? selected.trackName : names[0];
  const tracks = names.length > 1 ? primaryTrack + ' 외 ' + (names.length - 1) + '개' : primaryTrack;
  const differentYears = new Set(rules.map(r => yearText(r.recommendedYear))).size > 1;
  return {
    category: LIBERAL_LABELS[course.liberalCategory] || (selected ? CATEGORY_LABELS[selected.category] : groups.length > 1 ? '트랙별 상이' : groups[0]?.label),
    tracks: course.liberalArea || tracks,
    year: selected ? yearText(selected.recommendedYear)?.replace(' 권장', '') : differentYears ? '트랙별 상이' : year?.replace(' 권장', ''),
  };
}

export function offeredSummary(offeredTerms) {
  if (!offeredTerms?.length) return undefined;
  return offeredText(offeredTerms, false) + (offeredTerms.some(o => o.isSample) ? ' (예시)' : '');
}

export function statusSummary(status, history, loading, hasTarget) {
  if (loading) return '확인 중';
  if (!history) return '이수 확인 불가';
  if (status.locked && status.label === statusLabels.FAILED) return status.label + ' · 재수강 제한';
  if (status.label || status.term) return status.label;
  return hasTarget ? '미계획' : '이수 기록 없음';
}
