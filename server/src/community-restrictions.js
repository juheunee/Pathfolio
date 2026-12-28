// 커뮤니티 작성 제한: 관리자가 숨긴 횟수에 따라 정해진 기간을 적용. 제한을 따로 저장하지 않아 숨김을 해제하면 횟수와 기간도 다시 계산됨
const DAY = 24 * 60 * 60 * 1000;
const COUNT_WINDOW = 365 * DAY;
const WARNING_SHOWN = 7 * DAY;
// 최근 1년의 1회는 경고, 2회 3일, 3회 7일, 4회부터 30일
const RESTRICT_DAYS = [0, 3, 7, 30];
const daysFor = (count) => RESTRICT_DAYS[Math.min(count, RESTRICT_DAYS.length) - 1];

// 한 작성자의 글과 댓글이 숨겨진 시각 목록으로 횟수, 제한 종료 시각, 다음에 숨기면 적용할 일수 계산
export function restrictionFrom(hiddenTimes, now = Date.now()) {
  const times = hiddenTimes.map(Number).sort((a, b) => a - b);
  const until = Math.max(0, ...times.map((time, i) => {
    const count = times.slice(0, i + 1).filter((t) => t > time - COUNT_WINDOW).length;
    // 경고는 제외. DB 시각이 서버보다 조금 앞서면 0일도 제한 중으로 계산됨
    return daysFor(count) ? time + daysFor(count) * DAY : 0;
  }));
  const hiddenCount = times.filter((t) => t > now - COUNT_WINDOW).length;
  return {
    hiddenCount,
    restrictedUntil: until > now ? new Date(until) : null,
    nextRestrictDays: daysFor(hiddenCount + 1),
    recentlyHidden: times.length > 0 && times.at(-1) > now - WARNING_SHOWN,
  };
}

// 작성자 번호별 제한. 숨긴 적이 없는 작성자도 결과에 포함
export async function loadRestrictions(conn, authorIds) {
  const times = new Map(authorIds.map((id) => [id, []]));
  if (times.size) {
    const ids = [...times.keys()];
    const { rows } = await conn.execute(
      `SELECT author_id AS "authorId", MIN(resolved_at) AS "hiddenAt" FROM community_reports
        WHERE status = 'HIDDEN' AND author_id IN (${ids.map((_, i) => ":" + (i + 1)).join(", ")})
        GROUP BY author_id, post_id, comment_id`, ids);
    for (const row of rows) times.get(row.authorId).push(row.hiddenAt);
  }
  return new Map([...times].map(([id, list]) => [id, restrictionFrom(list)]));
}
