import { Router } from "express";
import { z } from "zod";
import oracledb from "oracledb";
import { requireAuth } from "../auth.js";
import { inTransaction, withConnection } from "../db.js";
import { badRequest, forbidden, notFound, parseOrThrow } from "../errors.js";
import { atLeastOne, idField, newIdBind, toId } from "../roadmap-store.js";

export const communityRouter = Router();
communityRouter.use(requireAuth, (req, res, next) => {
  if (!["STUDENT", "ALUMNI"].includes(req.role)) throw forbidden();
  next();
});

const text = (max) => z.string().trim().min(1).refine((s) => Array.from(s).length <= max, `${max}자 이내로 입력해 주세요.`);
const category = z.enum(["ACADEMIC", "CAREER", "PROJECT", "CAMPUS", "FREE"]);
const editable = z.strictObject({
  category, title: text(100), content: text(5000), relatedTrackId: idField.nullable().optional(),
});
const createPost = editable.extend({ trackId: idField });
const editPost = editable.partial().refine(...atLeastOne);
const commentBody = z.strictObject({ content: text(1000) });
const filters = z.strictObject({
  trackId: z.union([z.literal("all"), idField]).optional(),
  relatedTrackId: idField.optional(),
  category: category.optional(),
  query: text(50).optional(),
  limit: z.string().regex(/^([1-9]|[1-4]\d|50)$/).transform(Number).default(20),
  cursor: idField.optional(),
});

const visiblePost = "p.deleted_at IS NULL AND p.hidden_at IS NULL";
const visibleComment = "c.deleted_at IS NULL AND c.hidden_at IS NULL";

function authorship(row, viewer) {
  const mine = row.authorId === viewer;
  return {
    author: { displayName: mine ? "나" : "참여자" },
    isMine: mine, canEdit: mine, canDelete: mine,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

async function checkTracks(conn, trackId, relatedTrackId) {
  if (trackId != null && trackId === relatedTrackId) throw badRequest("서로 다른 트랙을 선택해 주세요.");
  const ids = [trackId, relatedTrackId].filter((id) => id != null);
  if (!ids.length) return;
  const { rows } = await conn.execute("SELECT id FROM tracks WHERE id IN (:firstId, :secondId)",
    { firstId: ids[0], secondId: ids[1] ?? null });
  if (rows.length !== ids.length) throw badRequest("존재하지 않는 트랙입니다.");
}

const postFields = `p.id AS "id", p.author_id AS "authorId", p.category AS "category", p.title AS "title",
  t.id AS "trackId", t.name AS "trackName", r.id AS "relatedId", r.name AS "relatedName",
  p.created_at AS "createdAt", p.updated_at AS "updatedAt",
  (SELECT COUNT(*) FROM community_comments c WHERE c.post_id = p.id AND ${visibleComment}) AS "commentCount"`;
const postTables = `community_posts p JOIN tracks t ON t.id = p.track_id
  LEFT JOIN tracks r ON r.id = p.related_track_id`;

function postDto(row, viewer) {
  return {
    id: String(row.id), track: { id: String(row.trackId), name: row.trackName },
    relatedTrack: row.relatedId == null ? null : { id: String(row.relatedId), name: row.relatedName },
    category: row.category, title: row.title, commentCount: row.commentCount, ...authorship(row, viewer),
  };
}

async function detail(conn, id, viewer) {
  const { rows: [row] } = await conn.execute(
    `SELECT ${postFields}, p.content AS "content" FROM ${postTables} WHERE p.id = :id AND ${visiblePost}`,
    { id }, { fetchInfo: { content: { type: oracledb.STRING } } });
  if (!row) throw notFound();
  return { ...postDto(row, viewer), content: row.content };
}

communityRouter.get("/posts", async (req, res) => {
  const q = parseOrThrow(filters, req.query);
  const result = await withConnection(async (conn) => {
    let trackId = q.trackId;
    if (trackId === undefined) {
      const { rows: [account] } = await conn.execute(
        'SELECT actual_primary_track_id AS "primaryId" FROM accounts WHERE id = :viewer', { viewer: req.accountId });
      trackId = account.primaryId;
    } else if (trackId === "all") trackId = null;
    await checkTracks(conn, trackId, q.relatedTrackId);

    const where = [visiblePost];
    const binds = { fetchRows: q.limit + 1 };
    for (const [column, key, value] of [["track_id", "trackId", trackId],
      ["related_track_id", "relatedId", q.relatedTrackId], ["category", "category", q.category]]) {
      if (value == null) continue;
      where.push(`p.${column} = :${key}`);
      binds[key] = value;
    }
    if (q.query) {
      where.push("(INSTR(LOWER(p.title), LOWER(:keyword)) > 0 OR INSTR(LOWER(p.content), LOWER(:keyword)) > 0)");
      binds.keyword = q.query;
    }
    // 커서 행은 삭제 후에도 시각을 유지한다. Oracle의 소수 초 정밀도를 JS Date로 줄이지 않는다.
    if (q.cursor) {
      where.push(`EXISTS (SELECT 1 FROM community_posts anchor WHERE anchor.id = :cursorId
        AND (p.created_at < anchor.created_at OR (p.created_at = anchor.created_at AND p.id < anchor.id)))`);
      binds.cursorId = q.cursor;
    }
    const { rows } = await conn.execute(
      `SELECT ${postFields}, DBMS_LOB.SUBSTR(p.content, 240, 1) AS "preview"
         FROM ${postTables} WHERE ${where.join(" AND ")}
         ORDER BY p.created_at DESC, p.id DESC FETCH FIRST :fetchRows ROWS ONLY`, binds);
    const items = rows.slice(0, q.limit).map((row) => ({
      ...postDto(row, req.accountId), preview: Array.from(row.preview).slice(0, 120).join(""),
    }));
    return { items, nextCursor: rows.length > q.limit ? items.at(-1).id : null,
      trackId: trackId == null ? null : String(trackId) };
  });
  res.json(result);
});

communityRouter.get("/posts/:postId", async (req, res) => {
  res.json(await withConnection((conn) => detail(conn, toId(req.params.postId), req.accountId)));
});

communityRouter.post("/posts", async (req, res) => {
  const body = parseOrThrow(createPost, req.body);
  const post = await inTransaction(async (conn) => {
    await checkTracks(conn, body.trackId, body.relatedTrackId);
    const { outBinds } = await conn.execute(
      `INSERT INTO community_posts (author_id, track_id, related_track_id, category, title, content)
       VALUES (:viewer, :trackId, :relatedTrackId, :category, :title, :content) RETURNING id INTO :newId`,
      { ...body, viewer: req.accountId, relatedTrackId: body.relatedTrackId ?? null,
        content: { type: oracledb.CLOB, val: body.content }, newId: newIdBind() });
    return detail(conn, outBinds.newId[0], req.accountId);
  });
  res.status(201).json(post);
});

// 댓글 작업도 부모 글을 먼저 잠가 삭제·숨김과 동시에 처리되지 않도록 한다.
async function lockPost(conn, id, owner) {
  const { rows: [post] } = await conn.execute(
    `SELECT p.author_id AS "authorId", p.track_id AS "trackId" FROM community_posts p
      WHERE p.id = :id AND ${visiblePost} FOR UPDATE`, { id });
  if (!post) throw notFound();
  if (owner != null && post.authorId !== owner) throw forbidden();
  return post;
}

communityRouter.patch("/posts/:postId", async (req, res) => {
  const id = toId(req.params.postId);
  const body = parseOrThrow(editPost, req.body);
  res.json(await inTransaction(async (conn) => {
    const old = await lockPost(conn, id, req.accountId);
    if (body.relatedTrackId != null) await checkTracks(conn, old.trackId, body.relatedTrackId);
    const fields = { title: "title", content: "content", category: "category", relatedTrackId: "related_track_id" };
    const sets = Object.keys(body).map((key) => `${fields[key]} = :${key}`);
    const binds = { ...body, id };
    if (body.content) binds.content = { type: oracledb.CLOB, val: body.content };
    await conn.execute(`UPDATE community_posts SET ${sets.join(", ")}, updated_at = SYSTIMESTAMP WHERE id = :id`, binds);
    return detail(conn, id, req.accountId);
  }));
});

communityRouter.delete("/posts/:postId", async (req, res) => {
  const id = toId(req.params.postId);
  await inTransaction(async (conn) => {
    await lockPost(conn, id, req.accountId);
    await conn.execute("UPDATE community_posts SET deleted_at = SYSTIMESTAMP WHERE id = :id", { id });
  });
  res.status(204).end();
});

const commentFields = `c.id AS "id", c.post_id AS "postId", c.author_id AS "authorId",
  c.content AS "content", c.created_at AS "createdAt", c.updated_at AS "updatedAt"`;

function commentDto(row, viewer) {
  return { id: String(row.id), postId: String(row.postId), content: row.content, ...authorship(row, viewer) };
}

communityRouter.get("/posts/:postId/comments", async (req, res) => {
  const { rows } = await withConnection((conn) => conn.execute(
    `SELECT ${commentFields} FROM community_posts p
       LEFT JOIN community_comments c ON c.post_id = p.id AND ${visibleComment}
      WHERE p.id = :id AND ${visiblePost} ORDER BY c.created_at, c.id`, { id: toId(req.params.postId) }));
  if (!rows.length) throw notFound();
  res.json({ items: rows.filter((r) => r.id != null).map((row) => commentDto(row, req.accountId)), nextCursor: null });
});

async function readComment(conn, id) {
  const { rows: [row] } = await conn.execute(
    `SELECT ${commentFields} FROM community_comments c JOIN community_posts p ON p.id = c.post_id
      WHERE c.id = :id AND ${visiblePost} AND ${visibleComment}`, { id });
  if (!row) throw notFound();
  return row;
}

communityRouter.post("/posts/:postId/comments", async (req, res) => {
  const postId = toId(req.params.postId);
  const { content } = parseOrThrow(commentBody, req.body);
  const comment = await inTransaction(async (conn) => {
    await lockPost(conn, postId);
    const { outBinds } = await conn.execute(
      `INSERT INTO community_comments (post_id, author_id, content) VALUES (:postId, :viewer, :content)
       RETURNING id INTO :newId`, { postId, viewer: req.accountId, content, newId: newIdBind() });
    return commentDto(await readComment(conn, outBinds.newId[0]), req.accountId);
  });
  res.status(201).json(comment);
});

async function changeComment(req, res) {
  const id = toId(req.params.commentId);
  const deleting = req.method === "DELETE";
  const body = deleting ? null : parseOrThrow(commentBody, req.body);
  const result = await inTransaction(async (conn) => {
    const row = await readComment(conn, id);
    if (row.authorId !== req.accountId) throw forbidden();
    await lockPost(conn, row.postId);
    const set = deleting ? "deleted_at = SYSTIMESTAMP" : "content = :content, updated_at = SYSTIMESTAMP";
    const { rowsAffected } = await conn.execute(
      `UPDATE community_comments SET ${set} WHERE id = :id AND deleted_at IS NULL AND hidden_at IS NULL`,
      { id, ...body });
    if (!rowsAffected) throw notFound();
    if (!deleting) return commentDto(await readComment(conn, id), req.accountId);
  });
  if (deleting) res.status(204).end();
  else res.json(result);
}

communityRouter.patch("/comments/:commentId", changeComment);
communityRouter.delete("/comments/:commentId", changeComment);
