// 유사 이수 학생 과목 추천(RECO-02) 계산. DB 없이 동작하는 순수 함수만 둠(조회는 routes/similar-courses.js)
// 방식: 들은 과목이 얼마나 겹치는지(자카드 유사도)로 비슷한 학생을 고르고, 그 학생들이 들었지만 나는 안 들은 과목을 셈
// 개인정보: 비슷한 학생이 누군지는 결과에 넣지 않고 "몇 명 중 몇 명"만 반환

// 내가 들은 과목이 이보다 적으면 비교할 근거가 부족해 계산하지 않음(1학년 1학기 정도)
export const MIN_MY_COURSES = 5;
// 비교에 쓰는 가장 비슷한 학생 수
export const TOP_PEERS = 10;
// 비슷한 학생이 이보다 적으면 결과를 숨김(인기 직무·집계와 같은 기준 5)
export const MIN_PEERS = 5;
// 한 명만 들은 과목은 특정 학생의 이수 내역이 드러날 수 있어 제외
export const MIN_COURSE_COUNT = 2;
// 추천 과목 수
export const TOP_COURSES = 5;

// 자카드 유사도 = 겹치는 과목 수 ÷ 둘 중 한 명이라도 들은 과목 수 (0~1)
export function jaccard(a, b) {
  if (a.size === 0 && b.size === 0) return 0;
  let common = 0;
  for (const id of a) if (b.has(id)) common++;
  return common / (a.size + b.size - common);
}

// 기록 행([{ accountId, courseId }]) → 학생별 과목 집합. 재수강으로 같은 과목이 여러 번 있어도 한 번
export function groupCourses(rows) {
  const map = new Map();
  for (const { accountId, courseId } of rows) {
    if (!map.has(accountId)) map.set(accountId, new Set());
    map.get(accountId).add(courseId);
  }
  return map;
}

/**
 * @param mine 내가 들은 과목 번호 Set
 * @param peers 다른 학생별 과목 Map(accountId → Set)
 * @param planned 대표 로드맵에 이미 계획한 과목 번호 Set. 비슷한 학생을 고를 때는 쓰지 않고 추천에서만 뺌
 * @param skip 추천하지 않는 과목 번호 Set(교양필수처럼 고르는 과목이 아닌 것). 비슷한 학생을 고를 때는 그대로 씀
 * @returns { reason, peerCount, minPeers, plannedExcluded, items: [{ courseId, count, ratio }] }
 *   plannedExcluded: 조건(2명 이상)을 넘었지만 이미 계획에 있어서 뺀 과목 수
 *   reason: null(정상) | 'FEW_COURSES'(내 이수 과목 부족) | 'FEW_PEERS'(비슷한 학생 부족)
 */
export function similarCourses(mine, peers, planned = new Set(), skip = new Set()) {
  const base = { minPeers: MIN_PEERS, minMyCourses: MIN_MY_COURSES, plannedExcluded: 0 };
  if (mine.size < MIN_MY_COURSES) return { ...base, reason: "FEW_COURSES", peerCount: 0, items: [] };

  // 유사도 높은 순, 같으면 번호 순(결과가 매번 같도록). 하나도 안 겹치는 학생은 제외
  const ranked = [...peers]
    .map(([accountId, courses]) => ({ accountId, courses, similarity: jaccard(mine, courses) }))
    .filter((p) => p.similarity > 0)
    .sort((a, b) => b.similarity - a.similarity || a.accountId - b.accountId)
    .slice(0, TOP_PEERS);
  if (ranked.length < MIN_PEERS) return { ...base, reason: "FEW_PEERS", peerCount: ranked.length, items: [] };

  // 과목별로 몇 명이 들었는지, 그 학생들의 유사도 합(같은 인원이면 더 비슷한 학생들이 들은 과목을 앞에)
  const tally = new Map();
  for (const peer of ranked) {
    for (const courseId of peer.courses) {
      if (mine.has(courseId) || skip.has(courseId)) continue;
      const t = tally.get(courseId) ?? { courseId, count: 0, weight: 0 };
      t.count++;
      t.weight += peer.similarity;
      tally.set(courseId, t);
    }
  }
  const enough = [...tally.values()].filter((t) => t.count >= MIN_COURSE_COUNT);
  const unplanned = enough.filter((t) => !planned.has(t.courseId));
  const items = unplanned
    .sort((a, b) => b.count - a.count || b.weight - a.weight || a.courseId - b.courseId)
    .slice(0, TOP_COURSES)
    .map(({ courseId, count }) => ({ courseId, count, ratio: Math.round((count / ranked.length) * 100) / 100 }));
  return { ...base, reason: null, peerCount: ranked.length, plannedExcluded: enough.length - unplanned.length, items };
}
