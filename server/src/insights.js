// 인기 희망 직무(SHARE-04), 선배 마일스톤 추천(ROAD-04) 집계 규칙. DB 없이 계산만 해서 단위 테스트
// 개인을 알아볼 수 없게 표본이 기준보다 적으면 숫자를 보내지 않음(관리자 집계와 같은 원칙). 자료 부족이면 표본 수도 보내지 않음

export const MIN_JOB_SAMPLE = 5;
export const MIN_ALUMNI = 3;
export const TOP_JOBS = 3;
export const TOP_MILESTONES = 5;

const ratio = (count, total) => (total > 0 ? Math.round((count / total) * 100) : 0);

/**
 * @param rows [{ jobId, name, category, count }] 직무별 대표 로드맵 수
 * @param sampleSize 직무를 정한 대표 로드맵 수
 */
export function popularJobs(rows, sampleSize) {
  if (sampleSize < MIN_JOB_SAMPLE) return { minSample: MIN_JOB_SAMPLE, isHidden: true, items: [] };
  const items = [...rows]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"))
    .slice(0, TOP_JOBS)
    .map((r) => ({ job: { id: String(r.jobId), name: r.name, category: r.category }, count: r.count, ratio: ratio(r.count, sampleSize) }));
  return { sampleSize, minSample: MIN_JOB_SAMPLE, isHidden: false, items };
}

/**
 * @param rows [{ roadmapId, kind, title, year }] 같은 직무 졸업생 로드맵의 마일스톤 한 줄씩
 * @param alumniCount 같은 직무 졸업생 대표 로드맵 수
 */
export function milestoneSuggestions(rows, alumniCount) {
  if (alumniCount < MIN_ALUMNI) return { minSample: MIN_ALUMNI, isHidden: true, items: [] };
  // 같은 종류·제목을 하나로 묶음. 인원은 로드맵(작성자) 기준으로 한 번만 셈(1년 차와 2년 차에 같은 목표를 넣어도 1명)
  // 연차는 로드맵마다 한 번씩 세서 가장 많이 넣은 연차(같으면 빠른 연차)
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.kind}\u0000${r.title}`;
    const g = groups.get(key) ?? { kind: r.kind, title: r.title, authors: new Set(), years: new Map() };
    g.authors.add(r.roadmapId);
    const years = g.years.get(r.year) ?? new Set();
    years.add(r.roadmapId);
    g.years.set(r.year, years);
    groups.set(key, g);
  }
  const items = [...groups.values()]
    .map((g) => {
      const [year] = [...g.years].sort((a, b) => b[1].size - a[1].size || a[0] - b[0])[0];
      const count = g.authors.size;
      return { kind: g.kind, title: g.title, yearAfterGraduation: year, count, ratio: ratio(count, alumniCount) };
    })
    // 한 명만 넣은 목표는 그 사람이 쓴 문구가 그대로 드러날 수 있어 제외
    .filter((m) => m.count >= 2)
    .sort((a, b) => b.count - a.count || a.yearAfterGraduation - b.yearAfterGraduation || a.title.localeCompare(b.title, "ko"))
    .slice(0, TOP_MILESTONES);
  return { alumniCount, minSample: MIN_ALUMNI, isHidden: false, items };
}
