// 로드맵 학기 칸: 계절학기, 상상더학기 칸 추가와 삭제(정규학기 칸은 로드맵 생성 때 만들고 지우지 않음)
import { Router } from "express";
import { z } from "zod";
import { inTransaction } from "../db.js";
import { conflict, notFound, parseOrThrow } from "../errors.js";
import { lockOwnRoadmap, newIdBind, toId, toTerm } from "../roadmap-store.js";

export const termsRouter = Router({ mergeParams: true });

const termSchema = z
  .object({ planYear: z.number().int().min(1).max(4), termCode: z.enum(["SUMMER", "WINTER", "SANGSANG"]) })
  .strict();

// POST /api/v1/roadmaps/:roadmapId/terms: 선택 학기 칸 추가. 같은 학년의 같은 학기 칸이 있으면 409
termsRouter.post("/", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const body = parseOrThrow(termSchema, req.body ?? {});

  const term = await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    try {
      const r = await conn.execute(
        `INSERT INTO roadmap_terms (roadmap_id, plan_year, term_code) VALUES (:roadmapId, :planYear, :termCode)
         RETURNING id INTO :newId`,
        { roadmapId, ...body, newId: newIdBind() },
      );
      return { ...toTerm({ id: r.outBinds.newId[0], ...body }), items: [] };
    } catch (err) {
      // ORA-00001: 로드맵, 학년, 학기 고유 제약 위반
      if (err.errorNum === 1) throw conflict("ALREADY_EXISTS", "이미 있는 학기 칸입니다.");
      throw err;
    }
  });
  res.status(201).json(term);
});

// DELETE /api/v1/roadmaps/:roadmapId/terms/:termId: 비어 있는 선택 학기 칸만 삭제(카드 유실 방지)
termsRouter.delete("/:termId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const termId = toId(req.params.termId);

  await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    const [term] = (
      await conn.execute(
        `SELECT t.term_code AS "termCode", (SELECT COUNT(*) FROM roadmap_items i WHERE i.term_id = t.id) AS "itemCount"
           FROM roadmap_terms t WHERE t.id = :termId AND t.roadmap_id = :roadmapId`,
        { termId, roadmapId },
      )
    ).rows;
    if (!term) throw notFound("학기 칸을 찾을 수 없습니다.");
    if (term.termCode === "1" || term.termCode === "2") {
      throw conflict("STATE_CONFLICT", "정규학기 칸은 삭제할 수 없습니다.");
    }
    if (term.itemCount > 0) {
      throw conflict("STATE_CONFLICT", "카드가 있는 학기 칸은 삭제할 수 없습니다. 카드를 먼저 옮기거나 삭제해 주세요.");
    }
    await conn.execute(`DELETE FROM roadmap_terms WHERE id = :termId`, { termId });
  });
  res.status(204).end();
});
