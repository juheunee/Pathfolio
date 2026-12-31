// 관리자 신고 처리(/api/v1/admin/reports): 같은 글이나 댓글의 신고를 한 건으로 묶어 조회하고 숨김, 문제 없음, 소명 처리
import { Router } from "express";
import oracledb from "oracledb";
import { z } from "zod";
import { hideTarget, loadRestrictions, targetOf } from "../community-restrictions.js";
import { inTransaction, withConnection } from "../db.js";
import { conflict, notFound, parseOrThrow } from "../errors.js";
import { idField, toId } from "../roadmap-store.js";

export const adminReportsRouter = Router();

const statuses = z.enum(["OPEN", "HIDDEN", "APPEALED", "DISMISSED"]);
const listSchema = z.strictObject({
  status: statuses.default("OPEN"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: idField.optional(),
});

// 글과 댓글 번호를 OR 로 묶어 조인하면 Oracle 26ai 가 FETCH FIRST 와 함께 쓸 때 일부 묶음을 빠뜨려 DECODE 로 비교
// 묶음의 번호는 가장 최근 신고의 번호. 이름, 로그인 ID 등 신원은 조회하지 않고 작성자 번호는 횟수 계산에만 사용
const LIST = `
  WITH targets AS (
    SELECT MAX(id) AS last_id, post_id, comment_id FROM community_reports
     WHERE status = :status GROUP BY post_id, comment_id
    HAVING :afterId IS NULL OR MAX(id) < :afterId
     ORDER BY MAX(id) DESC FETCH FIRST :fetchRows ROWS ONLY)
  SELECT t.last_id AS "id", NVL2(t.post_id, 'POST', 'COMMENT') AS "targetType", p.title AS "postTitle",
         p.content AS "postContent", c.content AS "commentContent",
         NVL2(t.post_id, p.deleted_at, c.deleted_at) AS "deletedAt",
         r.reason AS "reason", r.detail AS "detail", r.reported_title AS "reportedTitle",
         r.reported_content AS "reportedContent", r.created_at AS "createdAt", r.resolved_at AS "resolvedAt",
         r.author_id AS "authorId", t.post_id AS "postId", t.comment_id AS "commentId"
    FROM targets t
    JOIN community_reports r ON r.status = :status AND DECODE(r.post_id, t.post_id, 1) = 1 AND DECODE(r.comment_id, t.comment_id, 1) = 1
    LEFT JOIN community_comments c ON c.id = t.comment_id
    JOIN community_posts p ON p.id = NVL(t.post_id, c.post_id)
   ORDER BY t.last_id DESC, r.id`;

function toItem(rows, status, { hiddenCount, restrictedUntil }, hide) {
  const [first] = rows;
  const isPost = first.targetType === "POST";
  const title = isPost ? first.postTitle : null;
  const content = isPost ? first.postContent : first.commentContent;
  const reasons = {};
  // 신고 뒤 여러 번 고친 경우 신고마다 본 내용이 다를 수 있어 지금과 다른 내용을 모두 남김
  const earlier = new Map();
  for (const r of rows) {
    reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
    if (r.reportedTitle === title && r.reportedContent === content) continue;
    const key = JSON.stringify([r.reportedTitle, r.reportedContent]);
    const version = earlier.get(key) ?? { title: r.reportedTitle, content: r.reportedContent, reportCount: 0 };
    version.reportCount += 1;
    earlier.set(key, version);
  }
  return {
    id: String(first.id), status, targetType: first.targetType, postTitle: first.postTitle, title, content,
    isDeleted: first.deletedAt != null,
    earlierVersions: [...earlier.values()],
    reportCount: rows.length,
    reasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })),
    details: rows.map((r) => r.detail).filter(Boolean),
    firstReportedAt: first.createdAt, resolvedAt: first.resolvedAt,
    author: { hiddenCount, restrictedUntil },
    hide: hide ? { isAuto: hide.isAuto, appeal: hide.appeal, appealedAt: hide.appealedAt, rejectedAt: hide.rejectedAt } : null,
  };
}

// 신고 묶음 번호별 해제되지 않은 숨김
async function loadHides(conn, rows) {
  const hides = new Map();
  for (const [column, key] of [["post_id", "postId"], ["comment_id", "commentId"]]) {
    const groups = new Map(rows.filter((r) => r[key]).map((r) => [r[key], r.id]));
    if (!groups.size) continue;
    const { rows: found } = await conn.execute(
      `SELECT ${column} AS "targetId", is_auto AS "isAuto", appeal AS "appeal", appealed_at AS "appealedAt", rejected_at AS "rejectedAt"
         FROM community_hides WHERE released_at IS NULL AND ${column} IN (${[...groups].map((_, i) => ":" + (i + 1)).join(", ")})`,
      [...groups.keys()]);
    for (const hide of found) hides.set(groups.get(hide.targetId), hide);
  }
  return hides;
}

// GET /api/v1/admin/reports?status=OPEN: 처리 상태별 신고 목록. 최근 신고 순
adminReportsRouter.get("/", async (req, res) => {
  const q = parseOrThrow(listSchema, req.query);
  const { rows, authors, hides } = await withConnection(async (conn) => {
    const { rows } = await conn.execute(LIST,
      { status: q.status, afterId: { type: oracledb.NUMBER, val: q.cursor ?? null }, fetchRows: q.limit + 1 },
      { fetchInfo: { postContent: { type: oracledb.STRING }, reportedContent: { type: oracledb.STRING } } });
    return { rows, authors: await loadRestrictions(conn, rows.map((r) => r.authorId)), hides: await loadHides(conn, rows) };
  });
  const groups = [...Map.groupBy(rows, (r) => r.id).values()];
  const items = groups.slice(0, q.limit).map((group) => toItem(group, q.status, authors.get(group[0].authorId), hides.get(group[0].id)));
  res.json({ items, nextCursor: groups.length > q.limit ? items.at(-1).id : null });
});

const decisionSchema = z.strictObject({
  currentStatus: statuses,
  status: z.enum(["HIDDEN", "DISMISSED"]),
}).refine((d) => d.status !== d.currentStatus, { path: ["status"], message: "지금과 다른 상태를 보내 주세요." });

// PATCH /api/v1/admin/reports/:reportId: 숨김 또는 소명을 받아들이지 않음(HIDDEN), 문제 없음 또는 숨김 해제(DISMISSED)
adminReportsRouter.patch("/:reportId", async (req, res) => {
  const id = toId(req.params.reportId);
  const { currentStatus, status } = parseOrThrow(decisionSchema, req.body);
  await inTransaction(async (conn) => {
    const { rows: [target] } = await conn.execute(
      `SELECT r.post_id AS "postId", r.comment_id AS "commentId", NVL(r.post_id, c.post_id) AS "parentId"
         FROM community_reports r LEFT JOIN community_comments c ON c.id = r.comment_id WHERE r.id = :id`, { id });
    if (!target) throw notFound();
    // 신고 접수, 글 수정과 같은 순서로 글을 먼저 잠근 뒤 상태 확인
    await conn.execute("SELECT id FROM community_posts WHERE id = :id FOR UPDATE", { id: target.parentId });
    const { rows: [now] } = await conn.execute(
      `SELECT status AS "status" FROM community_reports WHERE id = :id`, { id });
    if (now.status !== currentStatus) throw conflict("STATE_CONFLICT", "이미 처리된 신고입니다. 목록을 다시 확인해 주세요.");

    const { table, column, targetId } = targetOf(target);
    if (status === "DISMISSED") {
      await conn.execute(`UPDATE ${table} SET hidden_at = NULL WHERE id = :targetId`, { targetId });
      await conn.execute(
        `UPDATE community_hides SET released_at = SYSTIMESTAMP WHERE ${column} = :targetId AND released_at IS NULL`, { targetId });
      // 문제 없음은 관리자가 본 신고까지만 처리. 그 사이 들어온 신고는 처리 전으로 유지
      await conn.execute(
        `UPDATE community_reports SET status = 'DISMISSED', resolved_at = SYSTIMESTAMP WHERE ${column} = :targetId AND id <= :id`,
        { targetId, id });
    } else if (currentStatus === "APPEALED") {
      await conn.execute(
        `UPDATE community_hides SET rejected_at = SYSTIMESTAMP WHERE ${column} = :targetId AND released_at IS NULL`, { targetId });
      await conn.execute(`UPDATE community_reports SET status = 'HIDDEN' WHERE ${column} = :targetId`, { targetId });
    } else await hideTarget(conn, target, false);
  });
  res.json({ id: String(id), status });
});
