// 로드맵 카드: 교과, 비교과, 학사제도, 교외활동 카드 추가, 학기 이동, 순서, 완료, 결과 메모, 인정 트랙 수정, 삭제
// 교과 카드는 넣을 때와 다른 학기로 옮길 때 plan-check 와 같은 규칙으로 검사(ROAD-02)
import { Router } from "express";
import { z } from "zod";
import { inTransaction } from "../db.js";
import { badRequest, notFound, parseOrThrow } from "../errors.js";
import { recognizingTracks } from "../graduation-store.js";
import { assertExists, assertTerm, atLeastOne, idField, loadItems, lockOwnRoadmap, newIdBind, toId } from "../roadmap-store.js";
import { checkCoursePlacement, throwIfBlocked } from "../plan-check.js";

export const itemsRouter = Router({ mergeParams: true });

// 종류별로 대상 칸 하나만 허용(다른 종류의 칸이 섞이면 400)
const createSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("COURSE"),
      termId: idField,
      courseId: idField,
      isRetake: z.boolean().default(false),
      recognizedTrackId: idField.nullable().default(null),
    })
    .strict(),
  z.object({ kind: z.literal("EXTRACURRICULAR"), termId: idField, programId: idField }).strict(),
  z.object({ kind: z.literal("ACADEMIC_PROGRAM"), termId: idField, academicProgramId: idField }).strict(),
  z.object({ kind: z.literal("EXTERNAL"), termId: idField, customTitle: z.string().trim().min(1).max(200) }).strict(),
]);

// 종류별 참조 대상: [표 이름, 요청 칸]
const TARGETS = {
  COURSE: ["courses", "courseId"],
  EXTRACURRICULAR: ["extracurricular_programs", "programId"],
  ACADEMIC_PROGRAM: ["academic_programs", "academicProgramId"],
};

const patchSchema = z
  .object({
    termId: idField,
    sortOrder: z.number().int().min(0),
    isCompleted: z.boolean(),
    resultNote: z.string().max(500).nullable(),
    recognizedTrackId: idField.nullable(),
    completedAt: z.iso.datetime({ offset: true }),
  })
  .partial()
  .strict()
  .refine(...atLeastOne)
  .refine((b) => b.completedAt === undefined || b.isCompleted === true, {
    message: "완료 시각은 isCompleted 가 true 일 때만 보낼 수 있습니다.",
    path: ["completedAt"],
  });

// 인정 트랙은 이 로드맵의 1·2트랙이면서 그 과목을 인정하는 트랙만 허용
async function assertRecognizedTrack(conn, roadmapId, courseId, trackId) {
  const tracks = await recognizingTracks(conn, roadmapId, courseId);
  if (!tracks.some((t) => t.id === trackId)) {
    throw badRequest("입력값을 확인해 주세요.", [
      { field: "recognizedTrackId", message: "이 로드맵의 트랙 중 이 과목을 인정하는 트랙만 고를 수 있습니다." },
    ]);
  }
}

// 칸 안 카드 순서를 0부터 다시 매김. placeId 를 주면 그 카드를 position 자리에 넣음(없으면 맨 뒤)
async function reorderTerm(conn, termId, placeId, position) {
  const r = await conn.execute(
    `SELECT id AS "id" FROM roadmap_items WHERE term_id = :termId AND id <> :placeId ORDER BY sort_order, id`,
    { termId, placeId: placeId ?? 0 },
  );
  const ids = r.rows.map((row) => row.id);
  if (placeId) ids.splice(Math.min(position ?? ids.length, ids.length), 0, placeId);
  if (ids.length === 0) return;
  await conn.executeMany(
    `UPDATE roadmap_items SET term_id = :termId, sort_order = :sortOrder WHERE id = :id`,
    ids.map((id, sortOrder) => ({ id, termId, sortOrder })),
  );
}

// 학기 칸 맨 뒤에 카드 저장 후 새 카드 ID 반환. 카드 추가, 카드 가져오기가 함께 사용(검사는 호출하는 쪽에서)
export async function insertItem(conn, roadmapId, termId, card) {
  const r = await conn.execute(
    `INSERT INTO roadmap_items
       (roadmap_id, term_id, kind, course_id, program_id, academic_program_id, custom_title, is_retake, recognized_track_id, sort_order)
     VALUES (:roadmapId, :termId, :kind, :courseId, :programId, :academicProgramId, :customTitle, :isRetake, :recognizedTrackId,
             (SELECT COUNT(*) FROM roadmap_items WHERE term_id = :termId))
     RETURNING id INTO :newId`,
    {
      roadmapId,
      termId,
      kind: card.kind,
      courseId: card.courseId ?? null,
      programId: card.programId ?? null,
      academicProgramId: card.academicProgramId ?? null,
      customTitle: card.customTitle ?? null,
      isRetake: card.isRetake ?? false,
      recognizedTrackId: card.recognizedTrackId ?? null,
      newId: newIdBind(),
    },
  );
  return r.outBinds.newId[0];
}

async function findItem(conn, roadmapId, itemId) {
  const [item] = (
    await conn.execute(
      `SELECT term_id AS "termId", completed_at AS "completedAt", kind AS "kind", course_id AS "courseId",
              is_retake AS "isRetake"
         FROM roadmap_items WHERE id = :itemId AND roadmap_id = :roadmapId`,
      { itemId, roadmapId },
    )
  ).rows;
  if (!item) throw notFound("카드를 찾을 수 없습니다.");
  return item;
}

// POST /api/v1/roadmaps/:roadmapId/items: 학기 칸 맨 뒤에 카드 추가
itemsRouter.post("/", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const body = parseOrThrow(createSchema, req.body ?? {});

  const item = await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    await assertTerm(conn, roadmapId, body.termId);
    const target = TARGETS[body.kind];
    if (target) await assertExists(conn, target[0], body[target[1]], target[1]);
    if (body.kind === "COURSE") {
      throwIfBlocked(
        await checkCoursePlacement(conn, {
          roadmapId,
          accountId: req.accountId,
          termId: body.termId,
          courseId: body.courseId,
          isRetake: body.isRetake,
        }),
      );
      if (body.recognizedTrackId != null) await assertRecognizedTrack(conn, roadmapId, body.courseId, body.recognizedTrackId);
    }

    const itemId = await insertItem(conn, roadmapId, body.termId, body);
    return (await loadItems(conn, roadmapId, itemId))[0];
  });
  res.status(201).json(item);
});

// PATCH /api/v1/roadmaps/:roadmapId/items/:itemId: 학기 이동, 순서(sortOrder 는 대상 칸 안 0부터 위치), 완료, 결과 메모, 인정 트랙(null 이면 선택 해제)
itemsRouter.patch("/:itemId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const itemId = toId(req.params.itemId);
  const body = parseOrThrow(patchSchema, req.body ?? {});

  const item = await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    const current = await findItem(conn, roadmapId, itemId);

    const set = {};
    if (body.isCompleted === false) Object.assign(set, { is_completed: false, completed_at: null });
    if (body.isCompleted === true) {
      // 완료 시각: 보낸 값, 이미 완료된 카드면 기존 값, 새로 완료하면 지금
      const completedAt = body.completedAt ? new Date(body.completedAt) : (current.completedAt ?? new Date());
      Object.assign(set, { is_completed: true, completed_at: completedAt });
    }
    if (body.resultNote !== undefined) set.result_note = body.resultNote;
    if (body.recognizedTrackId !== undefined) {
      if (current.kind !== "COURSE") {
        throw badRequest("입력값을 확인해 주세요.", [{ field: "recognizedTrackId", message: "교과 카드에만 정할 수 있습니다." }]);
      }
      if (body.recognizedTrackId != null) await assertRecognizedTrack(conn, roadmapId, current.courseId, body.recognizedTrackId);
      set.recognized_track_id = body.recognizedTrackId;
    }
    const columns = Object.keys(set);
    if (columns.length > 0) {
      await conn.execute(
        `UPDATE roadmap_items SET ${columns.map((c) => `${c} = :${c}`).join(", ")} WHERE id = :itemId`,
        { ...set, itemId },
      );
    }

    if (body.termId !== undefined || body.sortOrder !== undefined) {
      const termId = body.termId ?? current.termId;
      if (termId !== current.termId) {
        await assertTerm(conn, roadmapId, termId);
        if (current.kind === "COURSE") {
          throwIfBlocked(
            await checkCoursePlacement(conn, {
              roadmapId,
              accountId: req.accountId,
              termId,
              courseId: current.courseId,
              isRetake: current.isRetake,
              excludeItemId: itemId,
            }),
          );
        }
      }
      await reorderTerm(conn, termId, itemId, body.sortOrder);
      if (termId !== current.termId) await reorderTerm(conn, current.termId);
    }
    return (await loadItems(conn, roadmapId, itemId))[0];
  });
  res.json(item);
});

// DELETE /api/v1/roadmaps/:roadmapId/items/:itemId: 카드 삭제 후 같은 칸 순서 다시 매김
itemsRouter.delete("/:itemId", async (req, res) => {
  const roadmapId = toId(req.params.roadmapId);
  const itemId = toId(req.params.itemId);

  await inTransaction(async (conn) => {
    await lockOwnRoadmap(conn, roadmapId, req.accountId);
    const { termId } = await findItem(conn, roadmapId, itemId);
    await conn.execute(`DELETE FROM roadmap_items WHERE id = :itemId`, { itemId });
    await reorderTerm(conn, termId);
  });
  res.status(204).end();
});
