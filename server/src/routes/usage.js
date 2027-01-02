// 화면 이용 기록(ADMIN-01): 학생이 연 화면의 횟수를 더함
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { parseOrThrow } from "../errors.js";
import { recordUsage, SCREENS } from "../usage.js";

export const usageRouter = Router();

const schema = z.object({ screen: z.enum(Object.keys(SCREENS)) }).strict();

// POST /api/v1/usage: 화면을 연 횟수 1 증가. 관리자는 학생 이용 현황에 섞이지 않도록 세지 않음
usageRouter.post("/usage", requireAuth, async (req, res) => {
  const { screen } = parseOrThrow(schema, req.body ?? {});
  if (req.role !== "ADMIN") await recordUsage(req.accountId, screen);
  res.status(204).end();
});
