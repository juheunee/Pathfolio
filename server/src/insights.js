// 인기 희망 직무(SHARE-04), 선배 마일스톤 추천(ROAD-04) 집계 규칙. DB 없이 계산만 해서 단위 테스트
// 개인을 알아볼 수 없게 표본이 기준보다 적으면 숫자를 보내지 않음(관리자 집계와 같은 원칙)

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
  if (sampleSize < MIN_JOB_SAMPLE) return { sampleSize, minSample: MIN_JOB_SAMPLE, isHidden: true, items: [] };
  const items = [...rows]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"))
    .slice(0, TOP_JOBS)
    .map((r) => ({ job: { id: String(r.jobId), name: r.name, category: r.category }, count: r.count, ratio: ratio(r.count, sampleSize) }));
  return { sampleSize, minSample: MIN_JOB_SAMPLE, isHidden: false, items };
}

/**
 * @param rows [{ kind, title, year, count }] 같은 직무 졸업생 로드맵의 마일스톤(종류·제목·연차별 로드맵 수)
 * @param alumniCount 같은 직무 졸업생 대표 로드맵 수
 */
export function milestoneSuggestions(rows, alumniCount) {
  if (alumniCount < MIN_ALUMNI) return { alumniCount, minSample: MIN_ALUMNI, isHidden: true, items: [] };
  // 같은 종류·제목을 하나로 묶고, 연차는 가장 많이 넣은 연차(같으면 빠른 연차)
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.kind}\u0000${r.title}`;
    const g = groups.get(key) ?? { kind: r.kind, title: r.title, count: 0, years: new Map() };
    g.count += r.count;
    g.years.set(r.year, (g.years.get(r.year) ?? 0) + r.count);
    groups.set(key, g);
  }
  const items = [...groups.values()]
    .map((g) => {
      const [year] = [...g.years].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      // 한 로드맵에 같은 마일스톤을 여러 번 넣었어도 인원보다 크게 세지 않음
      const count = Math.min(g.count, alumniCount);
      return { kind: g.kind, title: g.title, yearAfterGraduation: year, count, ratio: ratio(count, alumniCount) };
    })
    .sort((a, b) => b.count - a.count || a.yearAfterGraduation - b.yearAfterGraduation || a.title.localeCompare(b.title, "ko"))
    .slice(0, TOP_MILESTONES);
  return { alumniCount, minSample: MIN_ALUMNI, isHidden: false, items };
}
