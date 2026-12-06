// 로그인
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "../db.js";
import { signToken, defaultMode, effectiveMode } from "../auth.js";
import { parseOrThrow, unauthorized } from "../errors.js";

export const authRouter = Router();

const loginSchema = z.object({
  loginId: z.string({ error: "아이디를 입력해 주세요." }).trim().min(1, "아이디를 입력해 주세요."),
  password: z.string({ error: "비밀번호를 입력해 주세요." }).min(1, "비밀번호를 입력해 주세요."),
});

// POST /api/v1/auth/login
authRouter.post("/login", async (req, res) => {
  const { loginId, password } = parseOrThrow(loginSchema, req.body ?? {});
  const [account] = await query(
    `SELECT id AS "id", password_hash AS "passwordHash", role AS "role", display_name AS "displayName",
            grade_level AS "gradeLevel", mode_override AS "modeOverride"
       FROM accounts WHERE login_id = :loginId AND status = 'ACTIVE'`,
    { loginId },
  );
  // 없는 아이디와 틀린 비밀번호를 같은 오류로 응답(아이디 존재 여부 비공개)
  const ok = account && (await bcrypt.compare(password, account.passwordHash));
  if (!ok) throw unauthorized("아이디 또는 비밀번호가 올바르지 않습니다.");

  res.json({
    accessToken: signToken(account.id),
    account: {
      id: String(account.id),
      role: account.role,
      displayName: account.displayName,
      defaultMode: defaultMode(account),
      effectiveMode: effectiveMode(account),
    },
  });
});
