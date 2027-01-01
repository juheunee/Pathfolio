import { Router } from "express";
import { z } from "zod";
import oracledb from "oracledb";
import { requireAuth } from "../auth.js";
import { autoHide, loadOwnHides, loadRestrictions, submitAppeal } from "../community-restrictions.js";
import { inTransaction, withConnection } from "../db.js";
import { badRequest, conflict, forbidden, HttpError, notFound, parseOrThrow } from "../errors.js";
import { atLeastOne, idField, newIdBind, toId } from "../roadmap-store.js";

export const communityRouter = Router();
communityRouter.use(requireAuth, (req, res, next) => {
  if (!["STUDENT", "ALUMNI"].includes(req.role)) throw forbidden();
  next();
});

const text = (max) => z.string().trim().min(1).refine((s) => Array.from(s).length <= max, `${max}자 이내로 입력해 주세요.`);
const category = z.enum(["ACADEMIC", "CAREER", "PROJECT", "CAMPUS", "FREE"]);
const editable = z.strictObject({
  courseIds: z.array(idField).max(5).refine((ids) => new Set(ids).size === ids.length,
    "같은 과목을 두 번 선택할 수 없습니다.").optional(),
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

const reportBody = z.strictObject({
  postId: idField.optional(), commentId: idField.optional(),
  reason: z.enum(["ABUSE", "SPAM", "PRIVACY", "OTHER"]), detail: text(300).optional(),
}).refine((b) => (b.postId === undefined) !== (b.commentId === undefined), "신고할 글이나 댓글을 하나만 보내 주세요.")
  .refine((b) => b.reason !== "OTHER" || b.detail, { path: ["detail"], message: "기타 사유는 내용을 입력해 주세요." });

const appealBody = z.strictObject({ content: text(500) });
const REPORTS_PER_DAY = 10;

const visiblePost = "p.deleted_at IS NULL AND p.hidden_at IS NULL";
const visibleComment = "c.deleted_at IS NULL AND c.hidden_at IS NULL";

// 작성자 배지에 쓰는 실제 소속: 1트랙, 트랙이 없으면 학부(1학년은 학년 포함). 글에 저장하지 않고 조회할 때마다 학적에서 읽음
const affiliationOf = (authorId) => `(SELECT NVL(t.name, TRIM(d.name || CASE a.grade_level WHEN 1 THEN ' 1학년' END))
    FROM accounts a LEFT JOIN tracks t ON t.id = a.actual_primary_track_id
    LEFT JOIN departments d ON d.id = a.department_id WHERE a.id = ${authorId}) AS "affiliation"`;

function authorship(row, viewer) {
  const mine = row.authorId === viewer;
  return {
    author: { displayName: mine ? "나" : "익명", affiliation: row.affiliation },
    isMine: mine, canEdit: mine, canDelete: mine,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

const restrictionOf = async (accountId) =>
  (await withConnection((conn) => loadRestrictions(conn, [accountId]))).get(accountId);

const deadline = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" });
// 한국어인데도 AM, PM으로 표시하는 Node 버전(ICU 78)이 있어 직접 변경
const koreanTime = (date) => deadline.format(date).replace("AM", "오전").replace("PM", "오후");

// 글, 댓글의 작성과 수정 앞에 붙이는 검사. 기존 글을 고쳐 제한을 피하지 못하도록 수정도 막고 삭제, 조회, 신고는 허용
async function requireWritable(req, res, next) {
  const { restrictedUntil } = await restrictionOf(req.accountId);
  if (restrictedUntil) throw new HttpError(403, "COMMUNITY_RESTRICTED", `${koreanTime(restrictedUntil)}까지 글을 작성할 수 없습니다.`);
  next();
}

// GET /api/v1/community/status: 본인의 이용 정지 종료 시각, 최근 1년 숨겨진 횟수, 최근 숨김에 대한 경고, 숨겨진 글과 댓글의 소명 상태
communityRouter.get("/status", async (req, res) => {
  const { restriction, hides } = await withConnection(async (conn) => ({
    restriction: (await loadRestrictions(conn, [req.accountId])).get(req.accountId),
    hides: await loadOwnHides(conn, req.accountId),
  }));
  const { hiddenCount, restrictedUntil, recentlyHidden, nextRestrictDays } = restriction;
  res.json({ hiddenCount, restrictedUntil, warning: !restrictedUntil && recentlyHidden ? { nextRestrictDays } : null, hides });
});

// POST /api/v1/community/hides/:hideId/appeal: 숨겨진 본인 글이나 댓글의 소명 요청. 이용 정지 중에도 가능
communityRouter.post("/hides/:hideId/appeal", async (req, res) => {
  const id = toId(req.params.hideId);
  const { content } = parseOrThrow(appealBody, req.body);
  await inTransaction((conn) => submitAppeal(conn, id, req.accountId, content));
  res.status(201).json({ id: String(id) });
});

async function checkTracks(conn, trackId, relatedTrackId) {
  if (trackId != null && trackId === relatedTrackId) throw badRequest("서로 다른 트랙을 선택해 주세요.");
  const ids = [trackId, relatedTrackId].filter((id) => id != null);
  if (!ids.length) return;
  const { rows } = await conn.execute("SELECT id FROM tracks WHERE id IN (:firstId, :secondId)",
    { firstId: ids[0], secondId: ids[1] ?? null });
  if (rows.length !== ids.length) throw badRequest("존재하지 않는 트랙입니다.");
}

const postFields = `p.id AS "id", p.author_id AS "authorId", ${affiliationOf("p.author_id")}, p.category AS "category", p.title AS "title",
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

const placeholders = (ids) => ids.map((_, i) => `:${i + 1}`).join(", ");

async function checkCourses(conn, ids) {
  if (!ids?.length) return;
  const { rows } = await conn.execute(`SELECT id FROM courses WHERE id IN (${placeholders(ids)})`, ids);
  if (rows.length !== ids.length) throw badRequest("존재하지 않는 과목입니다.");
}

async function insertCourses(conn, postId, ids) {
  if (!ids?.length) return;
  await conn.executeMany(
    "INSERT INTO community_post_courses (post_id, course_id, sort_order) VALUES (:1, :2, :3)",
    ids.map((id, index) => [postId, id, index]));
}

// 커서와 댓글 수를 계산한 뒤 현재 페이지의 태그만 한 번에 읽는다.
async function attachCourses(conn, items) {
  if (!items.length) return;
  const ids = items.map((item) => Number(item.id));
  const tags = new Map(ids.map((id) => [id, []]));
  const { rows } = await conn.execute(
    `SELECT pc.post_id AS "postId", c.id AS "id", c.code AS "code", c.name AS "name", c.credits AS "credits"
       FROM community_post_courses pc JOIN courses c ON c.id = pc.course_id
      WHERE pc.post_id IN (${placeholders(ids)}) ORDER BY pc.post_id, pc.sort_order`, ids);
  for (const { postId, id, code, name, credits } of rows) {
    tags.get(postId).push({ id: String(id), code, name, credits });
  }
  for (const item of items) item.courseTags = tags.get(Number(item.id));
}

async function detail(conn, id, viewer) {
  const { rows: [row] } = await conn.execute(
    `SELECT ${postFields}, p.content AS "content" FROM ${postTables} WHERE p.id = :id AND ${visiblePost}`,
    { id }, { fetchInfo: { content: { type: oracledb.STRING } } });
  if (!row) throw notFound();
  const item = { ...postDto(row, viewer), content: row.content };
  await attachCourses(conn, [item]);
  return item;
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
    const items = rows.slice(0, q.limit).map((row) => {
      const text = Array.from(row.preview);
      return { ...postDto(row, req.accountId), preview: text.length > 120 ? text.slice(0, 119).join("").trimEnd() + "…" : row.preview };
    });
    await attachCourses(conn, items);
    return { items, nextCursor: rows.length > q.limit ? items.at(-1).id : null,
      trackId: trackId == null ? null : String(trackId) };
  });
  res.json(result);
});

communityRouter.get("/posts/:postId", async (req, res) => {
  res.json(await withConnection((conn) => detail(conn, toId(req.params.postId), req.accountId)));
});

communityRouter.post("/posts", requireWritable, async (req, res) => {
  const { courseIds, ...body } = parseOrThrow(createPost, req.body);
  const post = await inTransaction(async (conn) => {
    await checkTracks(conn, body.trackId, body.relatedTrackId);
    await checkCourses(conn, courseIds);
    const { outBinds } = await conn.execute(
      `INSERT INTO community_posts (author_id, track_id, related_track_id, category, title, content)
       VALUES (:viewer, :trackId, :relatedTrackId, :category, :title, :content) RETURNING id INTO :newId`,
      { ...body, viewer: req.accountId, relatedTrackId: body.relatedTrackId ?? null,
        content: { type: oracledb.CLOB, val: body.content }, newId: newIdBind() });
    await insertCourses(conn, outBinds.newId[0], courseIds);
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

communityRouter.patch("/posts/:postId", requireWritable, async (req, res) => {
  const id = toId(req.params.postId);
  const { courseIds, ...body } = parseOrThrow(editPost, req.body);
  res.json(await inTransaction(async (conn) => {
    const old = await lockPost(conn, id, req.accountId);
    if (body.relatedTrackId != null) await checkTracks(conn, old.trackId, body.relatedTrackId);
    const fields = { title: "title", content: "content", category: "category", relatedTrackId: "related_track_id" };
    const sets = Object.keys(body).map((key) => `${fields[key]} = :${key}`);
    const binds = { ...body, id };
    if (body.content) binds.content = { type: oracledb.CLOB, val: body.content };
    if (courseIds !== undefined) {
      await checkCourses(conn, courseIds);
      await conn.execute("DELETE FROM community_post_courses WHERE post_id = :id", { id });
      await insertCourses(conn, id, courseIds);
    }
    sets.push("updated_at = SYSTIMESTAMP");
    await conn.execute(`UPDATE community_posts SET ${sets.join(", ")} WHERE id = :id`, binds);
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
  ${affiliationOf("c.author_id")}, c.content AS "content", c.created_at AS "createdAt", c.updated_at AS "updatedAt"`;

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

communityRouter.post("/posts/:postId/comments", requireWritable, async (req, res) => {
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

communityRouter.patch("/comments/:commentId", requireWritable, changeComment);
communityRouter.delete("/comments/:commentId", changeComment);

// 하루(한국 시각 자정부터) 신고 횟수 확인. 동시에 보낸 신고도 순서대로 세도록 신고자 계정을 잠금
async function checkReportLimit(conn, viewer) {
  await conn.execute("SELECT id FROM accounts WHERE id = :viewer FOR UPDATE", { viewer });
  const { rows: [{ count }] } = await conn.execute(
    `SELECT COUNT(*) AS "count" FROM community_reports WHERE reporter_id = :viewer
        AND CAST(created_at AT TIME ZONE 'Asia/Seoul' AS DATE) >= TRUNC(CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul' AS DATE))`, { viewer });
  if (count >= REPORTS_PER_DAY) {
    throw new HttpError(429, "REPORT_LIMIT", `신고는 하루에 ${REPORTS_PER_DAY}번까지 할 수 있습니다. 내일 다시 시도해 주세요.`);
  }
}

// POST /api/v1/community/reports: 글 또는 댓글 신고. 신고 당시 내용을 함께 저장하고 5건이 모이면 자동 숨김
communityRouter.post("/reports", async (req, res) => {
  const { postId = null, commentId = null, reason, detail: note = null } = parseOrThrow(reportBody, req.body);
  const id = await inTransaction(async (conn) => {
    const parentId = postId ?? (await readComment(conn, commentId)).postId;
    const post = await lockPost(conn, parentId);
    const target = postId ? { ...(await detail(conn, postId, req.accountId)), authorId: post.authorId }
      : await readComment(conn, commentId);
    if (target.authorId === req.accountId) throw forbidden("본인이 쓴 글과 댓글은 신고할 수 없습니다.");
    await checkReportLimit(conn, req.accountId);
    let newId;
    try {
      const { outBinds } = await conn.execute(
        `INSERT INTO community_reports (reporter_id, author_id, post_id, comment_id, reason, detail, reported_title, reported_content)
         VALUES (:viewer, :authorId, :postId, :commentId, :reason, :note, :title, :content) RETURNING id INTO :newId`,
        { viewer: req.accountId, authorId: target.authorId, postId, commentId, reason, note,
          title: target.title ?? null, content: { type: oracledb.CLOB, val: target.content }, newId: newIdBind() });
      newId = outBinds.newId[0];
    } catch (err) {
      // ORA-00001: 같은 사람의 같은 대상 신고
      if (err.errorNum === 1) throw conflict("ALREADY_EXISTS", "이미 신고한 글이나 댓글입니다.");
      throw err;
    }
    await autoHide(conn, { postId, commentId });
    return newId;
  });
  res.status(201).json({ id: String(id) });
});
