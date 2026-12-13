// 로드맵 졸업 후 1~5년 마일스톤 카드 추가, 수정, 삭제
import { Router } from "express";
import { z } from "zod";
import { inTransaction } from "../db.js";
import { notFound, parseOrThrow } from "../errors.js";
import { atLeastOne, loadMilestones, lockOwnRoadmap, newIdBind, toId } from "../roadmap-store.js";

export const milestonesRouter = Router({ mergeParams: true });

const fields = {
  yearAfterGraduation: z.number().int().min(1).max(5),
  kind: z.enum(["CERTIFICATE", "EXAM", "GRAD_SCHOOL", "EMPLOYMENT", "JOB_CHANGE", "OTHER"]),
  title: z.string().trim().min(1).max(200),
  memo: z.string().max(500).nullable(),
  sortOrder: z.number().int().min(0).max(999),
};
const COLUMNS = {
  yearAfterGraduation: "year_after_graduation",
  kind: "kind",
  title: "title",
  memo: "memo",
  sortOrder: "sort_order",
};
const createSchema = z.object({ ...fields, memo: fields.memo.optional(), sortOrder: fields.sortOrder.optional() }).strict();
const patchSchema = z.object(fields).partial().strict().refine(...atLeastOne);

// POST /api/v1/roadmaps/:roadmapId/milestones: 마일스톤 추가. 순서를 안 보내면 같은 연차의 맨 뒤
milestonesRouter.post("/", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const body = parseOrThrow(createSchema, req.body ?? {});

  const milestone = await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    let sortOrder = body.sortOrder;
    if (sortOrder === undefined) {
      const r = await conn.execute(
        `SELECT COUNT(*) AS "n" FROM milestones WHERE roadmap_id = :roadmapId AND year_after_graduation = :year`,
        { roadmapId, year: body.yearAfterGraduation },
      );
      sortOrder = r.rows[0].n;
    }
    const r = await conn.execute(
      `INSERT INTO milestones (roadmap_id, year_after_graduation, kind, title, memo, sort_order)
       VALUES (:roadmapId, :yearAfterGraduation, :kind, :title, :memo, :sortOrder)
       RETURNING id INTO :newId`,
      { roadmapId, ...body, memo: body.memo ?? null, sortOrder, newId: newIdBind() },
    );
    return (await loadMilestones(conn, roadmapId, r.outBinds.newId[0]))[0];
  });
  res.status(201).json(milestone);
});

// PATCH /api/v1/roadmaps/:roadmapId/milestones/:milestoneId: 보낸 칸만 수정
milestonesRouter.patch("/:milestoneId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const milestoneId = toId(req.params.milestoneId);
  const body = parseOrThrow(patchSchema, req.body ?? {});

  const milestone = await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    const keys = Object.keys(body);
    const r = await conn.execute(
      `UPDATE milestones SET ${keys.map((k) => `${COLUMNS[k]} = :${k}`).join(", ")}
        WHERE id = :milestoneId AND roadmap_id = :roadmapId`,
      { ...body, milestoneId, roadmapId },
    );
    if (r.rowsAffected === 0) throw notFound("마일스톤을 찾을 수 없습니다.");
    return (await loadMilestones(conn, roadmapId, milestoneId))[0];
  });
  res.json(milestone);
});

// DELETE /api/v1/roadmaps/:roadmapId/milestones/:milestoneId
milestonesRouter.delete("/:milestoneId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const milestoneId = toId(req.params.milestoneId);

  await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    const r = await conn.execute(`DELETE FROM milestones WHERE id = :milestoneId AND roadmap_id = :roadmapId`, {
      milestoneId,
      roadmapId,
    });
    if (r.rowsAffected === 0) throw notFound("마일스톤을 찾을 수 없습니다.");
  });
  res.status(204).end();
});
