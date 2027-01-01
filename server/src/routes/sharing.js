// 로드맵 공개 범위 설정, 공개 목록, 공유 상세, 통째, 카드 가져오기, 관리자 추천 지정
// 열람 가능 여부는 모든 조회, 가져오기에서 서버가 같은 조건(VISIBLE_TO_VIEWER)으로 판정
import { Router } from "express";
import { z } from "zod";
import { inTransaction, withConnection } from "../db.js";
import { requireAuth } from "../auth.js";
import { badRequest, conflict, forbidden, notFound, parseOrThrow, unprocessable } from "../errors.js";
import { assertTerm, idField, loadItems, loadMilestones, loadRoadmap, lockOwnRoadmap, newIdBind, toId } from "../roadmap-store.js";
import { recognizingTracks } from "../graduation-store.js";
import { RETAKE_GRADES, checkCoursePlacement, latestRecord, throwIfBlocked } from "../plan-check.js";
import { insertItem } from "./roadmap-items.js";

export const sharingRouter = Router();
export const adminRoadmapsRouter = Router();

// 작성자 본인, PUBLIC, ANONYMOUS, 수락된 친구의 FRIENDS 로드맵만 열람 가능. 비활성 계정의 로드맵은 제외
// 쓰는 쪽에서 roadmaps 별칭 r, accounts 별칭 a, 열람자 바인드 :viewerId 필요
const VISIBLE_TO_VIEWER = `
  a.status = 'ACTIVE' AND (
    r.owner_id = :viewerId
    OR r.visibility IN ('PUBLIC', 'ANONYMOUS')
    OR (r.visibility = 'FRIENDS' AND EXISTS (
      SELECT 1 FROM friendships f
       WHERE f.status = 'ACCEPTED'
         AND ((f.requester_id = r.owner_id AND f.addressee_id = :viewerId)
           OR (f.requester_id = :viewerId AND f.addressee_id = r.owner_id))))
  )`;

// 공유 목록, 상세의 요약 칸. 가져오기 수는 성공한 통째, 카드 가져오기 기록 건수
const SHARED_SELECT = `
  SELECT r.id AS "id", r.owner_id AS "ownerId", r.title AS "title", r.visibility AS "visibility", r.show_name AS "showName",
         r.show_email AS "showEmail", r.is_recommended AS "isRecommended",
         r.recommendation_note AS "recommendationNote", r.updated_at AS "updatedAt",
         a.role AS "authorRole", a.display_name AS "authorName", a.email AS "authorEmail",
         p.id AS "primaryId", p.code AS "primaryCode", p.name AS "primaryName",
         s.id AS "secondaryId", s.code AS "secondaryCode", s.name AS "secondaryName",
         j.id AS "jobId", j.name AS "jobName",
         (SELECT COUNT(*) FROM roadmap_import_events e WHERE e.source_roadmap_id = r.id) AS "importCount"
    FROM roadmaps r
    JOIN accounts a ON a.id = r.owner_id
    JOIN tracks p ON p.id = r.primary_track_id
    JOIN tracks s ON s.id = r.secondary_track_id
    LEFT JOIN jobs j ON j.id = r.job_id`;

// 작성자 이름, 이메일은 PUBLIC에서 작성자가 고른 것만. 계정 ID는 응답에 넣지 않음
const toShared = (r) => ({
  id: String(r.id),
  title: r.title,
  visibility: r.visibility,
  primaryTrack: { id: String(r.primaryId), code: r.primaryCode, name: r.primaryName },
  secondaryTrack: { id: String(r.secondaryId), code: r.secondaryCode, name: r.secondaryName },
  job: r.jobId == null ? null : { id: String(r.jobId), name: r.jobName },
  isRecommended: r.isRecommended,
  recommendationNote: r.recommendationNote,
  author: {
    type: r.authorRole,
    displayName: r.visibility === "PUBLIC" && r.showName ? r.authorName : null,
    email: r.visibility === "PUBLIC" && r.showEmail ? r.authorEmail : null,
  },
  importCount: r.importCount,
  updatedAt: r.updatedAt,
});

const visibilitySchema = z
  .object({
    visibility: z.enum(["PRIVATE", "FRIENDS", "ANONYMOUS", "PUBLIC"]),
    showName: z.boolean().optional(),
    showEmail: z.boolean().optional(),
  })
  .strict();

// PATCH /api/v1/roadmaps/:roadmapId/visibility: 공개 범위 변경. 이름, 이메일 공개는 PUBLIC에서만, PUBLIC은 하나 이상
// 관리자 로드맵의 공개는 추천 지정, 해제로만 정함
sharingRouter.patch("/roadmaps/:roadmapId/visibility", requireAuth, async (req, res) => {
  if (req.role === "ADMIN") throw forbidden("관리자 로드맵은 추천으로 지정해 공개해 주세요.");
  const roadmapId = toId(req.params.roadmapId);
  const { visibility, showName = false, showEmail = false } = parseOrThrow(visibilitySchema, req.body ?? {});
  if (visibility === "PUBLIC" && !showName && !showEmail) {
    throw badRequest("입력값을 확인해 주세요.", [
      { field: "showName", message: "전체 공개는 이름, 이메일 중 하나 이상을 공개해야 합니다." },
    ]);
  }
  if (visibility !== "PUBLIC" && (showName || showEmail)) {
    throw badRequest("입력값을 확인해 주세요.", [
      { field: "showName", message: "이름, 이메일 공개는 전체 공개(PUBLIC)에서만 선택할 수 있습니다." },
    ]);
  }

  await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    await conn.execute(
      `UPDATE roadmaps SET visibility = :visibility, show_name = :showName, show_email = :showEmail WHERE id = :roadmapId`,
      { visibility, showName, showEmail, roadmapId },
    );
  });
  res.json({ id: String(roadmapId), visibility, showName, showEmail });
});

const listSchema = z
  .object({
    jobId: idField.optional(),
    primaryTrackId: idField.optional(),
    secondaryTrackId: idField.optional(),
    authorType: z.enum(["STUDENT", "ALUMNI", "ADMIN"]).optional(),
    recommended: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
    sort: z.enum(["RECENT", "RECOMMENDED", "IMPORTS"]).default("RECENT"),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().max(30).optional(),
  })
  .strict();

// 목록 조건과 DB 칸. 값은 바인드로만 넣음
const LIST_FILTERS = {
  jobId: "r.job_id",
  primaryTrackId: "r.primary_track_id",
  secondaryTrackId: "r.secondary_track_id",
  authorType: "a.role",
  recommended: "r.is_recommended",
};

// 정렬별 순서와 커서. 커서는 앞 쪽 마지막 행의 정렬값이라 넘기는 사이 행이 추가, 삭제돼도 겹치거나 빠지지 않음
// RECENT: 생성 역순(id), 커서 "id". RECOMMENDED: 추천 먼저, 같으면 id 역순, 커서 "추천이면 1, 아니면 0_id"
// IMPORTS: 가져오기 수 역순, 같으면 id 역순, 커서 "가져오기수_id"
const SORTS = {
  RECENT: {
    orderBy: `t."id" DESC`,
    pattern: /^(\d{1,10})$/,
    after: `t."id" < :afterId`,
    toBinds: ([, id]) => ({ afterId: Number(id) }),
    toCursor: (row) => String(row.id),
  },
  RECOMMENDED: {
    orderBy: `t."isRecommended" DESC, t."id" DESC`,
    pattern: /^([01])_(\d{1,10})$/,
    after: `(t."isRecommended" < :afterRecommended OR (t."isRecommended" = :afterRecommended AND t."id" < :afterId))`,
    toBinds: ([, recommended, id]) => ({ afterRecommended: recommended === "1", afterId: Number(id) }),
    toCursor: (row) => `${Number(row.isRecommended)}_${row.id}`,
  },
  IMPORTS: {
    orderBy: `t."importCount" DESC, t."id" DESC`,
    pattern: /^(\d{1,10})_(\d{1,10})$/,
    after: `(t."importCount" < :afterCount OR (t."importCount" = :afterCount AND t."id" < :afterId))`,
    toBinds: ([, count, id]) => ({ afterCount: Number(count), afterId: Number(id) }),
    toCursor: (row) => `${row.importCount}_${row.id}`,
  },
};

const IS_PUBLIC = "r.visibility IN ('PUBLIC', 'ANONYMOUS')";

// 공개 목록과 관리자 목록 공용 조회. scope 는 목록별 노출 범위 SQL, toItem 은 행을 응답 모양으로 바꾸는 함수
async function listShared(requestQuery, scope, binds = {}, toItem = toShared) {
  const q = parseOrThrow(listSchema, requestQuery);
  const where = [scope, "a.status = 'ACTIVE'"];
  for (const [key, column] of Object.entries(LIST_FILTERS)) {
    if (q[key] === undefined) continue;
    where.push(`${column} = :${key}`);
    binds[key] = q[key];
  }

  // 전체 개수는 쪽과 관계없이 조건에 맞는 로드맵 수라 커서 값을 넣기 전의 바인드 사용
  const filterSql = where.join(" AND ");
  const countBinds = { ...binds };

  const sort = SORTS[q.sort];
  let after = "";
  if (q.cursor !== undefined) {
    const match = sort.pattern.exec(q.cursor);
    if (!match) throw badRequest("입력값을 확인해 주세요.", [{ field: "cursor", message: "cursor 형식이 아닙니다." }]);
    after = `WHERE ${sort.after}`;
    Object.assign(binds, sort.toBinds(match));
  }

  // 가져오기 수 별칭으로 거르고 정렬하려고 한 번 감쌈. 다음 쪽이 있는지 알기 위해 한 행 더 읽음
  const { rows, totalCount } = await withConnection(async (conn) => {
    const r = await conn.execute(
      `SELECT * FROM (${SHARED_SELECT} WHERE ${filterSql}) t ${after}
        ORDER BY ${sort.orderBy} FETCH FIRST :fetchRows ROWS ONLY`,
      { ...binds, fetchRows: q.limit + 1 },
    );
    const count = await conn.execute(
      `SELECT COUNT(*) AS "n" FROM roadmaps r JOIN accounts a ON a.id = r.owner_id WHERE ${filterSql}`,
      countBinds,
    );
    return { rows: r.rows, totalCount: count.rows[0].n };
  });
  const items = rows.slice(0, q.limit);
  return {
    items: items.map(toItem),
    nextCursor: rows.length > q.limit ? sort.toCursor(items.at(-1)) : null,
    totalCount,
  };
}

// GET /api/v1/public/roadmaps: 공개 목록. PUBLIC, ANONYMOUS만 노출(FRIENDS, PRIVATE 제외)
sharingRouter.get("/public/roadmaps", requireAuth, async (req, res) => {
  res.json(await listShared(req.query, IS_PUBLIC));
});

// 관리자 목록의 한 줄. 본인이 작성한 로드맵만 편집할 수 있어 isMine 으로 구분
const toAdminItem = (accountId) => (r) => ({ ...toShared(r), isMine: r.ownerId === accountId });

// GET /api/v1/admin/roadmaps: 요청한 관리자가 작성한 로드맵(공개 범위 무관)과 공개된 로드맵. 조건과 페이지는 공개 목록과 같음
adminRoadmapsRouter.get("/", async (req, res) => {
  const scope = `(r.owner_id = :viewerId OR ${IS_PUBLIC})`;
  res.json(await listShared(req.query, scope, { viewerId: req.accountId }, toAdminItem(req.accountId)));
});

const recommendSchema = z
  .object({ isRecommended: z.boolean(), recommendationNote: z.string().trim().max(1000).nullable().default(null) })
  .strict();

// PATCH /api/v1/admin/roadmaps/:roadmapId: 추천 지정, 해제와 추천 이유 저장. 해제하면 이유도 비움
// 요청한 관리자가 작성한 로드맵은 추천하면 전체 공개, 해제하면 비공개로 바꿈. 다른 사람의 로드맵은 공개 범위 유지
// 로드맵 내용이 바뀐 것이 아니므로 수정 시각은 그대로 둠
adminRoadmapsRouter.patch("/:roadmapId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const { isRecommended, recommendationNote } = parseOrThrow(recommendSchema, req.body ?? {});

  const row = await inTransaction(async (conn) => {
    // 확인과 저장 사이에 작성자가 공개 범위를 좁히지 못하게 잠금
    const [current] = (
      await conn.execute(
        `SELECT visibility AS "visibility", owner_id AS "ownerId" FROM roadmaps
          WHERE id = :roadmapId AND owner_id IN (SELECT id FROM accounts WHERE status = 'ACTIVE') FOR UPDATE`,
        { roadmapId },
      )
    ).rows;
    if (!current) throw notFound("로드맵을 찾을 수 없습니다.");
    if (current.ownerId === req.accountId) {
      await conn.execute(
        `UPDATE roadmaps SET visibility = :visibility, show_name = :isRecommended, show_email = FALSE WHERE id = :roadmapId`,
        { visibility: isRecommended ? "PUBLIC" : "PRIVATE", isRecommended, roadmapId },
      );
    } else if (isRecommended && !["PUBLIC", "ANONYMOUS"].includes(current.visibility)) {
      throw unprocessable("ROADMAP_NOT_PUBLIC", "전체 공개 또는 익명 공개인 로드맵만 추천할 수 있습니다.");
    }
    await conn.execute(
      `UPDATE roadmaps SET is_recommended = :isRecommended, recommendation_note = :note WHERE id = :roadmapId`,
      { isRecommended, note: isRecommended ? recommendationNote : null, roadmapId },
    );
    return (await conn.execute(`${SHARED_SELECT} WHERE r.id = :roadmapId`, { roadmapId })).rows[0];
  });
  res.json(toAdminItem(req.accountId)(row));
});

// GET /api/v1/shared/roadmaps/:roadmapId: 공유 상세(읽기 전용). 볼 수 없는 로드맵은 존재를 숨기고 404
// 카드의 완료 메모, 완료 시각, 재수강 표시는 작성자 개인 기록이라 제외
sharingRouter.get("/shared/roadmaps/:roadmapId", requireAuth, async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const roadmap = await withConnection(async (conn) => {
    const r = await conn.execute(`${SHARED_SELECT} WHERE r.id = :roadmapId AND ${VISIBLE_TO_VIEWER}`, {
      roadmapId,
      viewerId: req.accountId,
    });
    if (r.rows.length === 0) throw notFound("로드맵을 찾을 수 없습니다.");

    const terms = await conn.execute(
      `SELECT id AS "id", plan_year AS "planYear", term_code AS "termCode"
         FROM roadmap_terms WHERE roadmap_id = :roadmapId
        ORDER BY plan_year, CASE term_code WHEN '1' THEN 1 WHEN 'SUMMER' THEN 2 WHEN '2' THEN 3 WHEN 'WINTER' THEN 4 ELSE 5 END`,
      { roadmapId },
    );
    const items = (await loadItems(conn, roadmapId)).map(
      ({ resultNote, completedAt, isRetake, ...item }) => item,
    );
    return {
      ...toShared(r.rows[0]),
      terms: terms.rows.map((t) => ({
        id: String(t.id),
        planYear: t.planYear,
        termCode: t.termCode,
        items: items.filter((i) => i.termId === String(t.id)),
      })),
      milestones: await loadMilestones(conn, roadmapId),
    };
  });
  res.json(roadmap);
});

// 가져오기 요청 키. 화면이 요청마다 새로 만들고 재전송 때 같은 값을 보냄
const IDEMPOTENCY_KEY = /^[\x21-\x7e]{1,100}$/;

function readIdempotencyKey(req) {
  const key = req.get("Idempotency-Key");
  if (!key || !IDEMPOTENCY_KEY.test(key)) {
    throw badRequest("입력값을 확인해 주세요.", [
      { field: "Idempotency-Key", message: "요청마다 1~100자의 영문, 숫자, 기호로 된 키를 헤더에 보내 주세요." },
    ]);
  }
  return key;
}

// 같은 계정의 이전 가져오기 기록. 호출 전 계정 행을 잠가 같은 키의 동시 요청이 순서대로 처리됨
async function findImportEvent(conn, accountId, requestKey) {
  const r = await conn.execute(
    `SELECT import_kind AS "kind", source_roadmap_id AS "sourceRoadmapId", target_roadmap_id AS "targetRoadmapId",
            source_item_id AS "sourceItemId", target_item_id AS "targetItemId"
       FROM roadmap_import_events WHERE imported_by_id = :accountId AND request_key = :requestKey`,
    { accountId, requestKey },
  );
  return r.rows[0] ?? null;
}

const keyReused = () =>
  conflict("STATE_CONFLICT", "이미 다른 가져오기 요청에 사용한 키입니다. 새 요청에는 새 키를 보내 주세요.");

// 원본 행을 먼저 잠근 뒤 열람 가능 여부 확인. 확인과 복사 사이에 원본의 공개 범위, 카드가 바뀌지 않게 함
async function lockVisibleSource(conn, sourceRoadmapId, viewerId) {
  await conn.execute(`SELECT id FROM roadmaps WHERE id = :sourceRoadmapId FOR UPDATE`, { sourceRoadmapId });
  const r = await conn.execute(
    `SELECT r.owner_id AS "ownerId" FROM roadmaps r JOIN accounts a ON a.id = r.owner_id
      WHERE r.id = :sourceRoadmapId AND ${VISIBLE_TO_VIEWER}`,
    { sourceRoadmapId, viewerId },
  );
  if (r.rows.length === 0) throw notFound("로드맵을 찾을 수 없습니다.");
  if (r.rows[0].ownerId === viewerId) {
    throw badRequest("입력값을 확인해 주세요.", [
      { field: "sourceRoadmapId", message: "내 로드맵은 가져올 수 없습니다." },
    ]);
  }
}

const importSchema = z.object({ sourceRoadmapId: idField }).strict();

// POST /api/v1/roadmaps/imports: 원본의 학기 칸, 카드, 마일스톤을 내 새 로드맵으로 복사(PRIVATE, 대표 아님)
// 완료 표시, 완료 메모, 재수강 표시는 원본 작성자 기준이라 복사하지 않음. 성공 1회당 원본에 FULL 기록 1건
// 처음 수강한 카드가 있는 과목의 재수강 카드는 복사본에서 같은 과목 일반 카드 2장이 되므로 제외
sharingRouter.post("/roadmaps/imports", requireAuth, async (req, res) => {
  const requestKey = readIdempotencyKey(req);
  const { sourceRoadmapId } = parseOrThrow(importSchema, req.body ?? {});

  const roadmap = await inTransaction(async (conn) => {
    // 같은 계정의 가져오기를 순서대로 처리해 같은 키 재전송이 두 번 기록되지 않게 함
    await conn.execute(`SELECT id FROM accounts WHERE id = :accountId FOR UPDATE`, { accountId: req.accountId });

    const previous = await findImportEvent(conn, req.accountId, requestKey);
    if (previous) {
      if (previous.kind !== "FULL" || previous.sourceRoadmapId !== sourceRoadmapId) throw keyReused();
      if (previous.targetRoadmapId == null) throw notFound("이 요청으로 가져온 로드맵이 삭제되었습니다.");
      return loadRoadmap(conn, previous.targetRoadmapId, req.accountId);
    }

    await lockVisibleSource(conn, sourceRoadmapId, req.accountId);
    const [source] = (
      await conn.execute(
        `SELECT title AS "title", primary_track_id AS "primaryTrackId", secondary_track_id AS "secondaryTrackId",
                job_id AS "jobId"
           FROM roadmaps WHERE id = :sourceRoadmapId`,
        { sourceRoadmapId },
      )
    ).rows;
    const created = await conn.execute(
      `INSERT INTO roadmaps (owner_id, title, primary_track_id, secondary_track_id, job_id, visibility, copied_from_id)
       VALUES (:accountId, :title, :primaryTrackId, :secondaryTrackId, :jobId, 'PRIVATE', :sourceRoadmapId)
       RETURNING id INTO :newId`,
      { accountId: req.accountId, ...source, sourceRoadmapId, newId: newIdBind() },
    );
    const roadmapId = created.outBinds.newId[0];
    const binds = { roadmapId, sourceRoadmapId };
    await conn.execute(
      `INSERT INTO roadmap_terms (roadmap_id, plan_year, term_code, sort_order)
       SELECT :roadmapId, plan_year, term_code, sort_order FROM roadmap_terms WHERE roadmap_id = :sourceRoadmapId`,
      binds,
    );
    // 학년, 학기가 같은 새 학기 칸으로 카드 연결
    await conn.execute(
      `INSERT INTO roadmap_items (roadmap_id, term_id, kind, course_id, program_id, academic_program_id, custom_title, recognized_track_id, sort_order)
       SELECT :roadmapId, nt.id, i.kind, i.course_id, i.program_id, i.academic_program_id, i.custom_title, i.recognized_track_id, i.sort_order
         FROM roadmap_items i
         JOIN roadmap_terms ot ON ot.id = i.term_id
         JOIN roadmap_terms nt ON nt.roadmap_id = :roadmapId AND nt.plan_year = ot.plan_year AND nt.term_code = ot.term_code
        WHERE i.roadmap_id = :sourceRoadmapId
          AND NOT (i.is_retake AND EXISTS (
                SELECT 1 FROM roadmap_items o
                 WHERE o.roadmap_id = i.roadmap_id AND o.course_id = i.course_id AND NOT o.is_retake))`,
      binds,
    );
    await conn.execute(
      `INSERT INTO milestones (roadmap_id, year_after_graduation, kind, title, memo, sort_order)
       SELECT :roadmapId, year_after_graduation, kind, title, memo, sort_order FROM milestones WHERE roadmap_id = :sourceRoadmapId`,
      binds,
    );
    await conn.execute(
      `INSERT INTO roadmap_import_events (source_roadmap_id, imported_by_id, target_roadmap_id, import_kind, request_key)
       VALUES (:sourceRoadmapId, :accountId, :roadmapId, 'FULL', :requestKey)`,
      { ...binds, accountId: req.accountId, requestKey },
    );
    return loadRoadmap(conn, roadmapId, req.accountId);
  });
  res.status(201).json(roadmap);
});

const cardImportSchema = z.object({ sourceItemId: idField, termId: idField }).strict();

// POST /api/v1/roadmaps/:roadmapId/items/import: 볼 수 있는 다른 사람 로드맵의 카드 1장을 내 로드맵 학기 칸 맨 뒤에 복사
// 교과 카드는 카드 추가와 같은 배치 검사(plan-check). 완료 표시, 메모는 복사하지 않고 재수강 표시는 내 성적 기록으로 정함. 성공 1회당 원본에 CARD 기록 1건
sharingRouter.post("/roadmaps/:roadmapId/items/import", requireAuth, async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const requestKey = readIdempotencyKey(req);
  const { sourceItemId, termId } = parseOrThrow(cardImportSchema, req.body ?? {});

  const item = await inTransaction(async (conn) => {
    // 같은 계정의 가져오기를 순서대로 처리해 같은 키 재전송이 두 번 기록되지 않게 함
    await conn.execute(`SELECT id FROM accounts WHERE id = :accountId FOR UPDATE`, { accountId: req.accountId });

    const previous = await findImportEvent(conn, req.accountId, requestKey);
    if (previous) {
      // 원본 카드가 지워져 source_item_id 가 비었으면 원본 비교는 건너뜀
      if (previous.kind !== "CARD" || (previous.sourceItemId != null && previous.sourceItemId !== sourceItemId)) throw keyReused();
      if (previous.targetItemId == null) throw notFound("이 요청으로 가져온 카드가 삭제되었습니다.");
      if (previous.targetRoadmapId !== roadmapId) throw keyReused();
      const [done] = await loadItems(conn, roadmapId, previous.targetItemId);
      if (done.termId !== String(termId)) throw keyReused();
      return done;
    }

    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    await assertTerm(conn, roadmapId, termId);
    // 원본 로드맵은 잠그지 않고 카드 내용과 열람 가능 여부를 한 번에 읽음(서로의 로드맵에서 동시에 가져와도 교착 없음)
    const [source] = (
      await conn.execute(
        `SELECT i.roadmap_id AS "sourceRoadmapId", r.owner_id AS "ownerId", i.kind AS "kind", i.course_id AS "courseId",
                i.program_id AS "programId", i.academic_program_id AS "academicProgramId", i.custom_title AS "customTitle",
                i.recognized_track_id AS "recognizedTrackId"
           FROM roadmap_items i JOIN roadmaps r ON r.id = i.roadmap_id JOIN accounts a ON a.id = r.owner_id
          WHERE i.id = :sourceItemId AND ${VISIBLE_TO_VIEWER}`,
        { sourceItemId, viewerId: req.accountId },
      )
    ).rows;
    if (!source) throw notFound("카드를 찾을 수 없습니다.");
    if (source.ownerId === req.accountId) {
      throw badRequest("입력값을 확인해 주세요.", [{ field: "sourceItemId", message: "내 로드맵의 카드는 가져올 수 없습니다." }]);
    }
    let isRetake = false;
    let recognizedTrackId = null;
    if (source.kind === "COURSE") {
      // 가져오기 요청에는 재수강 표시 칸이 없어 내 마지막 성적이 C+ 이하면 재수강 카드로 저장(수강 중, B0 이상은 배치 검사가 막음)
      const records = (
        await conn.execute(
          `SELECT taken_year AS "takenYear", term_code AS "termCode", grade_letter AS "gradeLetter"
             FROM academic_records WHERE account_id = :accountId AND course_id = :courseId`,
          { accountId: req.accountId, courseId: source.courseId },
        )
      ).rows;
      isRetake = RETAKE_GRADES.has(latestRecord(records)?.gradeLetter);
      throwIfBlocked(
        await checkCoursePlacement(conn, { roadmapId, accountId: req.accountId, termId, courseId: source.courseId, isRetake }),
      );
      // 원본이 고른 인정 트랙은 내 로드맵 조합에서도 고를 수 있을 때만 복사
      const tracks = await recognizingTracks(conn, roadmapId, source.courseId);
      recognizedTrackId = tracks.find((t) => t.id === source.recognizedTrackId)?.id ?? null;
    }

    const itemId = await insertItem(conn, roadmapId, termId, { ...source, isRetake, recognizedTrackId });
    await conn.execute(
      `INSERT INTO roadmap_import_events
         (source_roadmap_id, source_item_id, imported_by_id, target_roadmap_id, target_item_id, import_kind, request_key)
       VALUES (:sourceRoadmapId, :sourceItemId, :accountId, :roadmapId, :itemId, 'CARD', :requestKey)`,
      { sourceRoadmapId: source.sourceRoadmapId, sourceItemId, accountId: req.accountId, roadmapId, itemId, requestKey },
    );
    return (await loadItems(conn, roadmapId, itemId))[0];
  });
  res.status(201).json(item);
});
