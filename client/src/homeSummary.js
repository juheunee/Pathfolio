// 재학생 홈 카드(S-03, TODO-05) 데이터 정리. 새 API 없이 기존 API(내 로드맵, 졸업 시뮬레이션, 재수강 대상)를 모음
// 학사일정 카드는 #83 의 UpcomingEvents 를 그대로 사용
import { apiRequest, getMyRoadmaps, getRoadmap, isRoadmapId } from './api.js';

// 대표 로드맵. 대표가 없으면 null(첫 로드맵으로 대신하지 않음: 홈 요약은 대표 기준)
export const representativeOf = items => items?.find(item => item.isRepresentative && isRoadmapId(item.id)) ?? null;

// 졸업 시뮬레이션 응답 → 홈 요약. 서버 판정값만 옮김
export function graduationSummary(simulation) {
  if (!simulation) return null;
  const total = simulation.requirements?.find(r => r.key === 'TOTAL_CREDITS');
  const verdict = !simulation.basis ? '판단 보류'
    : simulation.eligibleActual === true ? '졸업 가능'
    : simulation.eligibleWithPlan === true ? '계획대로면 졸업 가능'
    : simulation.eligibleWithPlan === false ? '졸업 불가' : '판단 보류';
  return {
    verdict,
    actual: total?.actual ?? null,
    withPlan: total?.withPlan ?? null,
    required: total?.required ?? null,
    missing: simulation.missingCredits?.length ?? 0,
  };
}

// 진행률 막대의 취득, 남은 계획 비율(%). 필요 학점을 넘으면 100%까지만
export function creditBar({ actual, withPlan, required }) {
  if (!required || actual == null || withPlan == null) return null;
  const percent = credits => Math.min(100, Math.round((credits / required) * 100));
  return { earned: percent(actual), planned: Math.max(0, percent(withPlan) - percent(actual)) };
}

// 카드별로 따로 불러와 하나가 실패해도 나머지는 표시
export async function loadEnrolledHome(auth) {
  const settle = p => p.then(data => ({ data }), error => ({ error }));
  const [maps, retake] = await Promise.all([
    settle(getMyRoadmaps(auth.token, auth.onUnauthenticated)),
    settle(apiRequest('/me/retake-options', auth)),
  ]);
  const roadmap = representativeOf(maps.data?.items);
  const simulation = roadmap
    ? await settle(apiRequest('/roadmaps/' + roadmap.id + '/graduation-simulation', auth)) : { data: null };
  return { maps, roadmap, simulation, retake };
}

// 졸업생 홈(UI 점검 10번): 대표 로드맵의 졸업 후 목표(연차순)와 공개 범위. 새 API 없이 내 로드맵·로드맵 상세를 씀
export async function loadAlumniHome(auth) {
  try {
    const maps = await getMyRoadmaps(auth.token, auth.onUnauthenticated);
    const summary = representativeOf(maps.items);
    if (!summary) return { roadmap: null };
    const roadmap = await getRoadmap(auth.token, summary.id, auth.onUnauthenticated);
    return { roadmap, goals: careerGoals(roadmap.milestones) };
  } catch (error) {
    return { error };
  }
}

// 졸업 후 목표를 연차, 정렬 순서대로
export const careerGoals = milestones => [...(milestones ?? [])]
  .sort((a, b) => a.yearAfterGraduation - b.yearAfterGraduation || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

// 공개 범위별 다음 행동 안내. 후배가 볼 수 있는 범위는 전체·익명 공개뿐(인기 직무·선배 목표 추천도 이 두 범위만 집계)
export const shareHint = visibility => (visibility === 'PUBLIC' || visibility === 'ANONYMOUS'
  ? '후배들이 공개 로드맵과 선배 목표 추천에서 이 계획을 볼 수 있어요.'
  : visibility === 'FRIENDS'
    ? '지금은 친구만 볼 수 있어요. 전체·익명 공개로 바꾸면 후배들에게 사례로 보여요.'
    : '지금은 나만 볼 수 있어요. 전체·익명 공개로 바꾸면 후배들에게 사례로 보여요.');

// 졸업생 홈 "다른 선배들의 사례" 링크: 내 1트랙을 1트랙으로 고른 졸업생 공개 로드맵. 1트랙이 없으면 졸업생 조건만
export function alumniCasesLink(profile) {
  const params = new URLSearchParams();
  const trackId = profile?.actualPrimaryTrack?.id;
  if (isRoadmapId(trackId)) params.set('primaryTrackId', trackId);
  params.set('authorType', 'ALUMNI');
  return '/public/roadmaps?' + params.toString();
}
