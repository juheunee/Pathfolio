// 로드맵 생성, 상세, 수정, 삭제, 대표 변경. 학기 칸, 카드, 마일스톤 라우터를 /roadmaps/:roadmapId 아래에 연결
import { Router } from "express";
import { z } from "zod";
import { inTransaction, withConnection } from "../db.js";
import { requireAuth } from "../auth.js";
import { badRequest, notFound, parseOrThrow } from "../errors.js";
import { assertExists, assertOwnRoadmap, atLeastOne, idField, loadRoadmap, lockOwnRoadmap, newIdBind, toId } from "../roadmap-store.js";
import { checkCoursePlacement } from "../plan-check.js";
import { selectableTracks } from "../graduation-store.js";
import { termsRouter } from "./roadmap-terms.js";
import { itemsRouter } from "./roadmap-items.js";
import { milestonesRouter } from "./milestones.js";
import { progressRouter } from "./progress.js";

export const roadmapsRouter = Router();
roadmapsRouter.use(requireAuth);
roadmapsRouter.use("/:roadmapId/terms", termsRouter);
roadmapsRouter.use("/:roadmapId/items", itemsRouter);
roadmapsRouter.use("/:roadmapId/milestones", milestonesRouter);
// GET /:roadmapId/progress, /:roadmapId/graduation-simulation
roadmapsRouter.use("/:roadmapId", progressRouter);

// 새 로드맵의 1~4학년 1, 2학기 칸. 계절학기, 상상더학기 칸은 사용자가 추가
const REGULAR_TERMS = [1, 2, 3, 4].flatMap((planYear) => ["1", "2"].map((termCode) => ({ planYear, termCode })));

const fields = {
  title: z.string().trim().min(1).max(100),
  primaryTrackId: idField,
  secondaryTrackId: idField,
  jobId: idField.nullable(),
};
const COLUMNS = { title: "title", primaryTrackId: "primary_track_id", secondaryTrackId: "secondary_track_id", jobId: "job_id" };
const createSchema = z.object({ ...fields, jobId: fields.jobId.optional() }).strict();
const patchSchema = z.object(fields).partial().strict().refine(...atLeastOne);

const sameTracks = () =>
  badRequest("입력값을 확인해 주세요.", [{ field: "secondaryTrackId", message: "1트랙과 2트랙은 달라야 합니다." }]);

// POST /api/v1/roadmaps: 로드맵과 정규학기 칸 8개 생성. 계정의 첫 로드맵이면 대표로 지정
// 관리자 로드맵은 추천으로 지정하기 전까지 학생에게 보이지 않도록 비공개로 시작
roadmapsRouter.post("/", async (req, res) => {
  const body = parseOrThrow(createSchema, req.body ?? {});
  if (body.primaryTrackId === body.secondaryTrackId) throw sameTracks();

  const roadmap = await inTransaction(async (conn) => {
    // 같은 계정의 동시 생성이 모두 첫 로드맵으로 판정되지 않도록 계정 행 잠금
    await conn.execute(`SELECT id FROM accounts WHERE id = :accountId FOR UPDATE`, { accountId: req.accountId });
    await assertExists(conn, "tracks", body.primaryTrackId, "primaryTrackId");
    await assertExists(conn, "tracks", body.secondaryTrackId, "secondaryTrackId");
    if (body.jobId) await assertExists(conn, "jobs", body.jobId, "jobId");

    const count = await conn.execute(`SELECT COUNT(*) AS "n" FROM roadmaps WHERE owner_id = :accountId`, {
      accountId: req.accountId,
    });
    const r = await conn.execute(
      `INSERT INTO roadmaps (owner_id, title, primary_track_id, secondary_track_id, job_id, visibility, is_representative)
       VALUES (:accountId, :title, :primaryTrackId, :secondaryTrackId, :jobId, :visibility, :isRepresentative)
       RETURNING id INTO :newId`,
      {
        accountId: req.accountId,
        title: body.title,
        primaryTrackId: body.primaryTrackId,
        secondaryTrackId: body.secondaryTrackId,
        jobId: body.jobId ?? null,
        visibility: req.role === "ADMIN" ? "PRIVATE" : "FRIENDS",
        isRepresentative: count.rows[0].n === 0,
        newId: newIdBind(),
      },
    );
    const roadmapId = r.outBinds.newId[0];
    await conn.executeMany(
      `INSERT INTO roadmap_terms (roadmap_id, plan_year, term_code) VALUES (:roadmapId, :planYear, :termCode)`,
      REGULAR_TERMS.map((t) => ({ roadmapId, ...t })),
    );
    return loadRoadmap(conn, roadmapId, req.accountId);
  });
  res.status(201).json(roadmap);
});

// GET /api/v1/roadmaps/:roadmapId: 본인 로드맵 상세(학기 칸, 카드, 마일스톤 포함)
roadmapsRouter.get("/:roadmapId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  res.json(await withConnection((conn) => loadRoadmap(conn, roadmapId, req.accountId)));
});

// PATCH /api/v1/roadmaps/:roadmapId: 제목, 트랙 조합, 희망 직무 수정(공개 범위는 별도 API)
roadmapsRouter.patch("/:roadmapId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const body = parseOrThrow(patchSchema, req.body ?? {});

  const roadmap = await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    const [current] = (
      await conn.execute(
        `SELECT primary_track_id AS "primaryTrackId", secondary_track_id AS "secondaryTrackId"
           FROM roadmaps WHERE id = :roadmapId`,
        { roadmapId },
      )
    ).rows;
    const primaryTrackId = body.primaryTrackId ?? current.primaryTrackId;
    const secondaryTrackId = body.secondaryTrackId ?? current.secondaryTrackId;
    if (primaryTrackId === secondaryTrackId) throw sameTracks();
    if (body.primaryTrackId) await assertExists(conn, "tracks", body.primaryTrackId, "primaryTrackId");
    if (body.secondaryTrackId) await assertExists(conn, "tracks", body.secondaryTrackId, "secondaryTrackId");
    if (body.jobId) await assertExists(conn, "jobs", body.jobId, "jobId");

    const keys = Object.keys(body);
    await conn.execute(
      `UPDATE roadmaps SET ${keys.map((k) => `${COLUMNS[k]} = :${k}`).join(", ")} WHERE id = :roadmapId`,
      { ...body, roadmapId },
    );
    // 바꾼 조합에 없는 트랙을 인정 트랙으로 고른 카드는 선택 해제
    await conn.execute(
      `UPDATE roadmap_items SET recognized_track_id = NULL
        WHERE roadmap_id = :roadmapId AND recognized_track_id NOT IN (:primaryTrackId, :secondaryTrackId)`,
      { roadmapId, primaryTrackId, secondaryTrackId },
    );
    return loadRoadmap(conn, roadmapId, req.accountId);
  });
  res.json(roadmap);
});

// DELETE /api/v1/roadmaps/:roadmapId: 학기 칸, 카드, 마일스톤까지 삭제. 대표였으면 대표 없음 상태
roadmapsRouter.delete("/:roadmapId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  await inTransaction(async (conn) => {
    const r = await conn.execute(`DELETE FROM roadmaps WHERE id = :roadmapId AND owner_id = :accountId`, {
      roadmapId,
      accountId: req.accountId,
    });
    if (r.rowsAffected === 0) throw notFound("로드맵을 찾을 수 없습니다.");
  });
  res.status(204).end();
});

// PUT /api/v1/roadmaps/:roadmapId/representative: 이전 대표 해제와 새 대표 지정을 한 트랜잭션으로 처리
roadmapsRouter.put("/:roadmapId/representative", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  await inTransaction(async (conn) => {
    // 같은 계정의 대표 변경이 동시에 오면 서로 다른 로드맵 행을 먼저 잠가 교착되므로 계정 행부터 잠금
    await conn.execute(`SELECT id FROM accounts WHERE id = :accountId FOR UPDATE`, { accountId: req.accountId });
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    await conn.execute(
      `UPDATE roadmaps SET is_representative = FALSE WHERE owner_id = :accountId AND is_representative AND id <> :roadmapId`,
      { accountId: req.accountId, roadmapId },
    );
    await conn.execute(`UPDATE roadmaps SET is_representative = TRUE WHERE id = :roadmapId`, { roadmapId });
  });
  res.json({ representativeRoadmapId: String(roadmapId) });
});

// POST /api/v1/roadmaps/:roadmapId/plan-check: 교과 카드를 학기 칸에 놓기 전 확인(저장하지 않음, ROAD-02)
// 새 카드는 courseId(+isRetake), 이미 있는 카드를 옮길 때는 itemId 를 보낸다. 카드 저장 API 도 같은 규칙으로 다시 검사
// 응답의 selectableTracks 는 학생이 인정 트랙을 고를 수 있는 과목일 때만 채움
const planCheckSchema = z
  .object({
    termId: idField,
    courseId: idField.optional(),
    isRetake: z.boolean().default(false),
    itemId: idField.optional(),
  })
  .strict()
  .refine((b) => (b.courseId === undefined) !== (b.itemId === undefined), {
    message: "courseId 와 itemId 중 하나만 보내 주세요.",
    path: ["courseId"],
  });

roadmapsRouter.post("/:roadmapId/plan-check", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const body = parseOrThrow(planCheckSchema, req.body ?? {});

  const result = await withConnection(async (conn) => {
    await assertOwnRoadmap(conn, roadmapId, req.accountId);
    let { courseId, isRetake } = body;
    if (body.itemId !== undefined) {
      const [item] = (
        await conn.execute(
          `SELECT course_id AS "courseId", is_retake AS "isRetake"
             FROM roadmap_items WHERE id = :itemId AND roadmap_id = :roadmapId AND kind = 'COURSE'`,
          { itemId: body.itemId, roadmapId },
        )
      ).rows;
      if (!item) throw notFound("교과 카드를 찾을 수 없습니다.");
      ({ courseId, isRetake } = item);
    }
    const check = await checkCoursePlacement(conn, {
      roadmapId,
      accountId: req.accountId,
      termId: body.termId,
      courseId,
      isRetake,
      excludeItemId: body.itemId,
    });
    return { ...check, selectableTracks: await selectableTracks(conn, { roadmapId, accountId: req.accountId, courseId }) };
  });
  res.json(result);
});
