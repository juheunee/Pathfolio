import { CATEGORY_LABELS, LIBERAL_LABELS, offeredText, recognitionGroups, yearText } from './trackInfo.js';

export function courseSummary(course, trackId) {
  const rules = course.recognitions || [];
  const selected = trackId ? rules.find(r => r.trackId != null && String(r.trackId) === String(trackId)) : null;
  const { groups, year } = recognitionGroups(rules);
  const names = [...new Set(rules.map(r => r.trackName))];
  const primaryTrack = selected ? selected.trackName : names[0];
  const tracks = names.length > 1 ? primaryTrack + ' 외 ' + (names.length - 1) + '개' : primaryTrack;
  const differentYears = new Set(rules.map(r => yearText(r.recommendedYear))).size > 1;
  return {
    category: LIBERAL_LABELS[course.liberalCategory] || (selected ? CATEGORY_LABELS[selected.category] : groups.length > 1 ? '트랙마다 다름' : groups[0]?.label),
    tracks: course.liberalArea || tracks,
    year: selected ? yearText(selected.recommendedYear)?.replace(' 권장', '') : differentYears ? '트랙마다 다름' : year?.replace(' 권장', ''),
  };
}

export function offeredSummary(offeredTerms) {
  if (!offeredTerms?.length) return undefined;
  return offeredText(offeredTerms, false) + (offeredTerms.some(o => o.isSample) ? ' (예시)' : '');
}

// 이수 기록이 없는 과목은 빈칸. 이수 내역을 못 불러온 경우와는 구분
export const statusSummary = (status, history, loading) => (!history && !loading ? '확인 불가' : status.label);
