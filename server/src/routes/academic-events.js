// 학사일정: 로그인 사용자 조회(홈 다가오는 일정, 로드맵 학기 칸)와 관리자 단건 등록, 수정, 삭제
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { inTransaction, query } from "../db.js";
import { badRequest, notFound, parseOrThrow } from "../errors.js";
import { atLeastOne, newIdBind, toId } from "../roadmap-store.js";

export const academicEventsRouter = Router();
export const adminEventsRouter = Router();

const SELECT = `SELECT id AS "id", title AS "title", category AS "category",
       TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate", TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
       target_grade AS "targetGrade", target_year AS "targetYear", target_term_code AS "targetTermCode",
       description AS "description", source_note AS "sourceNote", is_sample AS "isSample"
  FROM academic_events`;
const toEvent = (e) => ({ ...e, id: String(e.id) });

const fields = {
  title: z.string().trim().min(1).max(200),
  category: z.enum(["REGISTRATION", "TRACK_SELECTION", "EXTRACURRICULAR", "OTHER"]),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  targetGrade: z.number().int().min(1).max(6).nullable(),
  targetYear: z.number().int().min(2000).max(2100).nullable(),
  targetTermCode: z.enum(["1", "2", "SUMMER", "WINTER", "SANGSANG"]).nullable(),
  description: z.string().trim().max(1000).nullable(),
  sourceNote: z.string().trim().max(1000).nullable(),
  isSample: z.boolean(),
};
const OPTIONAL = { targetGrade: null, targetYear: null, targetTermCode: null, description: null, sourceNote: null, isSample: false };

// 수정은 기존 값과 합친 뒤 같은 규칙으로 검사
const eventSchema = z
  .object(fields)
  .strict()
  .refine((e) => e.endDate >= e.startDate, { message: "종료일은 시작일과 같거나 뒤여야 합니다.", path: ["endDate"] })
  .refine((e) => (e.targetYear === null) === (e.targetTermCode === null), {
    message: "대상 학기는 연도와 학기 구분을 함께 보내거나 둘 다 비워 주세요.",
    path: ["targetTermCode"],
  });
const createSchema = z.object(fields).partial(Object.fromEntries(Object.keys(OPTIONAL).map((k) => [k, true]))).strict();
const patchSchema = z.object(fields).partial().strict().refine(...atLeastOne);

const listSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  grade: z.coerce.number().int().min(1).max(6).optional(),
});

async function saveEvent(conn, e, eventId) {
  const values = `title = :title, category = :category,
       start_date = TO_DATE(:startDate, 'YYYY-MM-DD'), end_date = TO_DATE(:endDate, 'YYYY-MM-DD'),
       target_grade = :targetGrade, target_year = :targetYear, target_term_code = :targetTermCode,
       description = :description, source_note = :sourceNote, is_sample = :isSample`;
  if (eventId !== undefined) {
    await conn.execute(`UPDATE academic_events SET ${values} WHERE id = :eventId`, { ...e, eventId });
    return eventId;
  }
  const r = await conn.execute(
    `INSERT INTO academic_events
       (title, category, start_date, end_date, target_grade, target_year, target_term_code, description, source_note, is_sample)
     VALUES (:title, :category, TO_DATE(:startDate, 'YYYY-MM-DD'), TO_DATE(:endDate, 'YYYY-MM-DD'),
             :targetGrade, :targetYear, :targetTermCode, :description, :sourceNote, :isSample)
     RETURNING id INTO :newId`,
    { ...e, newId: newIdBind() },
  );
  return r.outBinds.newId[0];
}

const loadEvent = async (conn, id) => toEvent((await conn.execute(`${SELECT} WHERE id = :id`, { id })).rows[0]);

// GET /api/v1/academic-events?from=&to=&grade=: 기간과 겹치는 일정, grade 를 주면 그 학년 대상과 전 학년 대상만
academicEventsRouter.get("/academic-events", requireAuth, async (req, res) => {
  const q = parseOrThrow(listSchema, req.query);
  if (q.from && q.to && q.from > q.to) {
    throw badRequest("입력값을 확인해 주세요.", [{ field: "to", message: "조회 끝 날짜는 시작 날짜와 같거나 뒤여야 합니다." }]);
  }
  const rows = await query(
    `${SELECT}
      WHERE (:fromDate IS NULL OR end_date >= TO_DATE(:fromDate, 'YYYY-MM-DD'))
        AND (:toDate IS NULL OR start_date <= TO_DATE(:toDate, 'YYYY-MM-DD'))
        AND (:grade IS NULL OR target_grade IS NULL OR target_grade = :grade)
      ORDER BY start_date, id`,
    { fromDate: q.from ?? null, toDate: q.to ?? null, grade: q.grade ?? null },
  );
  res.json({ items: rows.map(toEvent) });
});

// POST /api/v1/admin/academic-events: 일정 단건 등록
adminEventsRouter.post("/", async (req, res) => {
  const body = parseOrThrow(createSchema, req.body ?? {});
  const event = parseOrThrow(eventSchema, { ...OPTIONAL, ...body });
  const saved = await inTransaction(async (conn) => loadEvent(conn, await saveEvent(conn, event)));
  res.status(201).json(saved);
});

// PATCH /api/v1/admin/academic-events/:eventId: 보낸 칸만 수정
adminEventsRouter.patch("/:eventId", async (req, res) => {
  const eventId = toId(req.params.eventId);
  const body = parseOrThrow(patchSchema, req.body ?? {});
  const saved = await inTransaction(async (conn) => {
    const [current] = (await conn.execute(`${SELECT} WHERE id = :eventId FOR UPDATE`, { eventId })).rows;
    if (!current) throw notFound("학사일정을 찾을 수 없습니다.");
    const { id, ...rest } = current;
    await saveEvent(conn, parseOrThrow(eventSchema, { ...rest, ...body }), eventId);
    return loadEvent(conn, eventId);
  });
  res.json(saved);
});

// DELETE /api/v1/admin/academic-events/:eventId: 일정 삭제. 다른 테이블이 참조하지 않아 행만 지움
adminEventsRouter.delete("/:eventId", async (req, res) => {
  const eventId = toId(req.params.eventId);
  await inTransaction(async (conn) => {
    const r = await conn.execute(`DELETE FROM academic_events WHERE id = :eventId`, { eventId });
    if (r.rowsAffected === 0) throw notFound("학사일정을 찾을 수 없습니다.");
  });
  res.status(204).end();
});
