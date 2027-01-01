// 홈 화면 데이터 정리. 새 API 없이 기존 API(내 로드맵, 졸업 시뮬레이션, 이수 내역, 재수강 대상, 공개 로드맵)를 모음
import { academicView, activityView } from './academicRecords.js';
import { apiRequest, getAcademicRecords, getExtracurricularRecords, getMyRoadmaps, getRoadmap, isRoadmapId } from './api.js';
import { publicPage } from './publicRoadmaps.js';
import { getRetakeOptions } from './retakeApi.js';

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

// 대표 로드맵과 졸업 요약. empty: 로드맵이 하나도 없는 계정(신입생 홈의 첫 로드맵 안내 기준)
// 졸업 시뮬레이션만 실패하면 로드맵 이름과 버튼은 그대로 표시
export async function loadMainRoadmap(auth) {
  const { items } = await getMyRoadmaps(auth.token, auth.onUnauthenticated);
  const roadmap = representativeOf(items);
  if (!roadmap) return { roadmap, empty: !items.length };
  return apiRequest('/roadmaps/' + roadmap.id + '/graduation-simulation', auth)
    .then(data => ({ roadmap, credits: graduationSummary(data) }), error => ({ roadmap, error }));
}

// 학업 숫자 카드. 재수강 과목 수는 이수 과목이 적은 신입생 대신 취득 학점을 표시
export async function loadStudyNumbers(auth, freshman) {
  const [{ summary }, { points }, retake] = await Promise.all([
    getAcademicRecords(auth.token, auth.onUnauthenticated).then(academicView),
    getExtracurricularRecords(auth.token, auth.onUnauthenticated).then(activityView),
    freshman ? null : getRetakeOptions(auth),
  ]);
  return {
    credits: summary?.credits ?? null,
    taking: summary ? summary.taking + summary.retaking : null,
    points: points.recognized ?? null,
    requiredPoints: points.required ?? null,
    retake: retake?.items.length ?? null,
  };
}

// 졸업생 홈: 대표 로드맵의 졸업 후 목표(연차순)와 공개 범위
export async function loadAlumniHome(auth) {
  const maps = await getMyRoadmaps(auth.token, auth.onUnauthenticated);
  const summary = representativeOf(maps.items);
  if (!summary) return { roadmap: null };
  const roadmap = await getRoadmap(auth.token, summary.id, auth.onUnauthenticated);
  return { roadmap, goals: careerGoals(roadmap.milestones) };
}

// 졸업생 홈: 내 1트랙 졸업생의 공개 로드맵 최대 4개. 본인 로드맵은 제외
const ALUMNI_CASES = 4;
export async function loadAlumniCases(profile, auth) {
  const filters = new URL(alumniCasesLink(profile), 'http://home').searchParams;
  const [page, mine] = await Promise.all([
    publicPage(filters, { limit: ALUMNI_CASES + 1 }, auth),
    getMyRoadmaps(auth.token, auth.onUnauthenticated),
  ]);
  const own = new Set(mine.items.map(item => item.id));
  return page.items.filter(item => !own.has(item.id)).slice(0, ALUMNI_CASES);
}

// 졸업 후 목표를 연차, 정렬 순서대로
export const careerGoals = milestones => [...(milestones ?? [])]
  .sort((a, b) => a.yearAfterGraduation - b.yearAfterGraduation || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

// 공개 범위별 설명. 후배가 볼 수 있는 범위는 전체, 익명 공개뿐(인기 직무와 선배 목표 추천도 이 두 범위만 집계)
export const sharedWithJuniors = visibility => visibility === 'PUBLIC' || visibility === 'ANONYMOUS';
export const shareHint = visibility => (sharedWithJuniors(visibility)
  ? '후배들이 공개 로드맵과 선배 목표 추천에서 이 계획을 볼 수 있어요.'
  : `지금은 ${visibility === 'FRIENDS' ? '친구만' : '나만'} 볼 수 있어요. 전체 공개나 익명 공개로 바꾸면 후배들도 볼 수 있어요.`);

// 졸업생 홈 "졸업생 로드맵" 더보기 링크: 내 1트랙을 1트랙으로 고른 졸업생 공개 로드맵. 1트랙이 없으면 졸업생 조건만
export function alumniCasesLink(profile) {
  const params = new URLSearchParams();
  const trackId = profile?.actualPrimaryTrack?.id;
  if (isRoadmapId(trackId)) params.set('primaryTrackId', trackId);
  params.set('authorType', 'ALUMNI');
  return '/public/roadmaps?' + params.toString();
}
