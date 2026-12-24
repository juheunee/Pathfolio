// 재학생 홈 카드(S-03, TODO-05) 데이터 정리. 새 API 없이 기존 API(내 로드맵, 졸업 시뮬레이션, 재수강 대상)를 모음
// 학사일정 카드는 #83 의 UpcomingEvents 를 그대로 사용
import { apiRequest, getMyRoadmaps, isRoadmapId } from './api.js';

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
