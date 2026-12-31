// 커뮤니티 숨김과 이용 정지: 숨긴 횟수에 따라 정해진 기간을 적용. 정지를 따로 저장하지 않아 숨김을 해제하면 횟수와 기간도 다시 계산됨
import { conflict, notFound } from "./errors.js";

const DAY = 24 * 60 * 60 * 1000;
const COUNT_WINDOW = 365 * DAY;
const NOTICE_SHOWN = 7 * DAY;
const APPEAL_WINDOW = 7 * DAY;
// 서로 다른 학생의 처리 전 신고가 이만큼 모이면 자동 숨김
const AUTO_HIDE_REPORTS = 5;
// 최근 1년의 1회는 경고, 2회 3일, 3회 7일, 4회부터 30일
const RESTRICT_DAYS = [0, 3, 7, 30];
const daysFor = (count) => RESTRICT_DAYS[Math.min(count, RESTRICT_DAYS.length) - 1];

const appealUntil = ({ hiddenAt }) => new Date(hiddenAt.getTime() + APPEAL_WINDOW);

// 숨김을 정지 횟수로 세기 시작한 시각. 아직 세지 않으면 null
// 관리자 숨김은 바로, 자동 숨김은 소명 기한이 지나거나 소명을 받아들이지 않은 때부터 계산
export function countedAt(hide, now = Date.now()) {
  if (!hide.isAuto) return hide.hiddenAt;
  if (hide.appealedAt) return hide.rejectedAt;
  return appealUntil(hide) <= now ? appealUntil(hide) : null;
}

// 한 작성자의 숨김을 세기 시작한 시각 목록으로 횟수, 정지 종료 시각, 다음에 숨기면 적용할 일수 계산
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
    recentlyHidden: times.length > 0 && times.at(-1) > now - NOTICE_SHOWN,
  };
}

const hideFields = `h.is_auto AS "isAuto", h.hidden_at AS "hiddenAt", h.appealed_at AS "appealedAt",
  h.rejected_at AS "rejectedAt", h.released_at AS "releasedAt"`;

// 작성자 번호별 정지. 숨긴 적이 없는 작성자도 결과에 포함
export async function loadRestrictions(conn, authorIds) {
  const times = new Map(authorIds.map((id) => [id, []]));
  if (times.size) {
    const ids = [...times.keys()];
    const { rows } = await conn.execute(
      `SELECT h.author_id AS "authorId", ${hideFields} FROM community_hides h
        WHERE h.released_at IS NULL AND h.author_id IN (${ids.map((_, i) => ":" + (i + 1)).join(", ")})`, ids);
    for (const row of rows) {
      const time = countedAt(row);
      if (time) times.get(row.authorId).push(time);
    }
  }
  return new Map([...times].map(([id, list]) => [id, restrictionFrom(list)]));
}

// 작성자에게 보여 줄 숨김 상태와 그 상태가 된 시각
// OPEN(소명 가능), PENDING(관리자 확인 중), REJECTED(받아들이지 않음), RESTORED(받아들여 해제), EXPIRED(기한 지남)
export function hideState(hide, now = Date.now()) {
  if (hide.releasedAt) return ["RESTORED", hide.releasedAt];
  if (hide.rejectedAt) return ["REJECTED", hide.rejectedAt];
  if (hide.appealedAt) return ["PENDING", null];
  return appealUntil(hide) > now ? ["OPEN", null] : ["EXPIRED", appealUntil(hide)];
}

// 본인의 숨겨진 글과 댓글. 끝난 결과는 7일 동안만 안내하고, 소명 없이 관리자가 해제한 숨김은 제외
export async function loadOwnHides(conn, accountId, now = Date.now()) {
  const { rows } = await conn.execute(
    `SELECT h.id AS "id", ${hideFields}, NVL2(h.post_id, 'POST', 'COMMENT') AS "targetType",
            p.id AS "postId", p.title AS "postTitle", c.content AS "commentContent"
       FROM community_hides h LEFT JOIN community_comments c ON c.id = h.comment_id
       JOIN community_posts p ON p.id = NVL(h.post_id, c.post_id)
      WHERE h.author_id = :accountId AND (h.released_at IS NULL OR h.appealed_at IS NOT NULL) ORDER BY h.id DESC`, { accountId });
  return rows.flatMap((row) => {
    const [state, since] = hideState(row, now);
    if (since && since <= now - NOTICE_SHOWN) return [];
    return [{
      id: String(row.id), targetType: row.targetType, postId: String(row.postId),
      text: row.targetType === "POST" ? row.postTitle : row.commentContent,
      isAuto: row.isAuto, state, appealUntil: state === "OPEN" ? appealUntil(row) : null,
    }];
  });
}

// 숨김, 소명, 해제의 대상. 숨김과 신고 표에서 같은 칸 이름 사용
export const targetOf = ({ postId, commentId }) =>
  postId ? { table: "community_posts", column: "post_id", targetId: postId }
    : { table: "community_comments", column: "comment_id", targetId: commentId };

// 글이나 댓글을 숨기고 그 대상의 신고를 모두 숨김으로 처리. 호출 전에 글을 잠가야 함
export async function hideTarget(conn, target, isAuto) {
  const { table, column, targetId } = targetOf(target);
  await conn.execute(`UPDATE ${table} SET hidden_at = SYSTIMESTAMP WHERE id = :targetId`, { targetId });
  await conn.execute(
    `INSERT INTO community_hides (author_id, ${column}, is_auto) SELECT author_id, id, :isAuto FROM ${table} WHERE id = :targetId`,
    { isAuto, targetId });
  await conn.execute(
    `UPDATE community_reports SET status = 'HIDDEN', resolved_at = SYSTIMESTAMP WHERE ${column} = :targetId`, { targetId });
}

// 처리 전 신고가 기준만큼 모였으면 숨김. 이미 처리된 신고는 다시 세지 않음
export async function autoHide(conn, target) {
  const { column, targetId } = targetOf(target);
  const { rows: [{ count }] } = await conn.execute(
    `SELECT COUNT(*) AS "count" FROM community_reports WHERE ${column} = :targetId AND status = 'OPEN'`, { targetId });
  if (count >= AUTO_HIDE_REPORTS) await hideTarget(conn, target, true);
}

// 작성자의 소명 접수. 숨김마다 한 번, 숨긴 뒤 7일 안에만 가능하고 남의 숨김은 존재를 알리지 않음
export async function submitAppeal(conn, id, accountId, appeal) {
  const read = async () => {
    const { rows: [row] } = await conn.execute(
      `SELECT ${hideFields}, h.post_id AS "postId", h.comment_id AS "commentId", NVL(h.post_id, c.post_id) AS "parentId"
         FROM community_hides h LEFT JOIN community_comments c ON c.id = h.comment_id
        WHERE h.id = :id AND h.author_id = :accountId`, { id, accountId });
    if (!row) throw notFound();
    return row;
  };
  // 신고 접수, 관리자 처리와 같은 순서로 글을 먼저 잠근 뒤 상태 확인
  await conn.execute("SELECT id FROM community_posts WHERE id = :parentId FOR UPDATE", { parentId: (await read()).parentId });
  const hide = await read();
  const [state] = hideState(hide);
  if (state === "EXPIRED") throw conflict("APPEAL_CLOSED", "소명할 수 있는 기간이 지났습니다.");
  if (state !== "OPEN") throw conflict("ALREADY_EXISTS", "이미 소명을 보냈거나 숨김이 해제되었습니다.");
  await conn.execute("UPDATE community_hides SET appeal = :appeal, appealed_at = SYSTIMESTAMP WHERE id = :id", { appeal, id });
  const { column, targetId } = targetOf(hide);
  await conn.execute(`UPDATE community_reports SET status = 'APPEALED' WHERE ${column} = :targetId`, { targetId });
}
