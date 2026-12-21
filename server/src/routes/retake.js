// 재수강 시뮬레이션(RESULT-03). /api/v1/me 아래에 연결. 로드맵과 상관없이 학생마다 하나이고 원장은 바꾸지 않음
import { Router } from "express";
import { z } from "zod";
import { withConnection } from "../db.js";
import { requireAuth } from "../auth.js";
import { parseOrThrow, unprocessable } from "../errors.js";
import { idField } from "../roadmap-store.js";
import { loadAccount, loadRecords } from "../graduation-store.js";
import {
  EXPECTED_GRADES, MAX_RETAKE_GRADE, NOTICE, RETAKE_LIMIT, computeGpa, retakeOptions, simulateRetakes, usedRetakeCredits,
} from "../retake.js";
import { stringifyIds } from "./progress.js";

export const retakeRouter = Router();
retakeRouter.use(requireAuth);

async function loadRetakeInput(accountId) {
  return withConnection(async (conn) => ({ account: await loadAccount(conn, accountId), records: await loadRecords(conn, accountId) }));
}

// GET /api/v1/me/retake-options: C+ 이하로 받은 과목, 지금 평점, 재수강 한도
retakeRouter.get("/retake-options", async (req, res) => {
  const { account, records } = await loadRetakeInput(req.accountId);
  const used = usedRetakeCredits(records);
  res.json(
    stringifyIds({
      current: computeGpa(records, { admissionYear: account.admissionYear }),
      retakeLimit: { total: RETAKE_LIMIT.total, perTerm: account.gradeLevel === 4 ? null : RETAKE_LIMIT.perTerm, used, remaining: RETAKE_LIMIT.total - used },
      maxGrade: MAX_RETAKE_GRADE,
      gradeOptions: EXPECTED_GRADES,
      items: retakeOptions(records),
      notice: NOTICE,
    }),
  );
});

const retakeSchema = z
  .object({
    retakes: z
      .array(z.object({ courseId: idField, expectedGrade: z.enum(EXPECTED_GRADES, { message: `예상 성적은 ${MAX_RETAKE_GRADE} 이하로 골라 주세요.` }) }).strict())
      .min(1)
      .refine((list) => new Set(list.map((r) => r.courseId)).size === list.length, "같은 과목을 두 번 넣을 수 없습니다."),
  })
  .strict();

// POST /api/v1/me/retake-simulation: 예상 성적으로 바꾼 평점과 취득학점, 한도 경고
retakeRouter.post("/retake-simulation", async (req, res) => {
  const body = parseOrThrow(retakeSchema, req.body ?? {});
  const { account, records } = await loadRetakeInput(req.accountId);
  const result = simulateRetakes(records, body.retakes, { admissionYear: account.admissionYear, gradeLevel: account.gradeLevel });
  if (result.error) {
    throw unprocessable("RETAKE_NOT_ALLOWED", "C+ 이하로 받은 과목만 재수강할 수 있습니다(재수강 중인 과목 제외).", {
      courseIds: result.error.courseIds.map(String),
    });
  }
  res.json(stringifyIds(result));
});
