// 로그인
import { randomUUID } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "../db.js";
import { signToken, defaultMode, effectiveMode } from "../auth.js";
import { addFailure, checkLock, clearFailures } from "../login-limit.js";
import { parseOrThrow, unauthorized } from "../errors.js";

export const authRouter = Router();

const loginSchema = z.object({
  loginId: z.string({ error: "아이디를 입력해 주세요." }).trim().min(1, "아이디를 입력해 주세요.").max(50, "아이디를 확인해 주세요."),
  password: z.string({ error: "비밀번호를 입력해 주세요." }).min(1, "비밀번호를 입력해 주세요."),
});

// 없는 아이디도 비밀번호 확인과 같은 시간이 걸리게 대신 비교하는 값(응답 속도로 아이디 존재 여부 추측 방지). 강도는 시드와 같은 10
const NO_ACCOUNT_HASH = bcrypt.hashSync(randomUUID(), 10);

// POST /api/v1/auth/login
authRouter.post("/login", async (req, res) => {
  const { loginId, password } = parseOrThrow(loginSchema, req.body ?? {});
  // 배포 서버는 Cloudflare 뒤에 있어 방문자 주소는 Cloudflare 가 채우는 헤더로 확인(X-Forwarded-For 는 방문자가 꾸밀 수 있음)
  const limitKey = JSON.stringify([loginId, req.get("CF-Connecting-IP") ?? req.ip]);
  checkLock(limitKey);
  const [account] = await query(
    `SELECT id AS "id", password_hash AS "passwordHash", role AS "role", display_name AS "displayName",
            grade_level AS "gradeLevel", mode_override AS "modeOverride"
       FROM accounts WHERE login_id = :loginId AND status = 'ACTIVE'`,
    { loginId },
  );
  // 없는 아이디와 틀린 비밀번호를 같은 오류로 응답(아이디 존재 여부 비공개)
  const matched = await bcrypt.compare(password, account?.passwordHash ?? NO_ACCOUNT_HASH);
  // 한꺼번에 보낸 요청이 비교하는 동안 잠겼으면 맞는 비밀번호여도 거절
  checkLock(limitKey);
  if (!account || !matched) {
    addFailure(limitKey);
    throw unauthorized("아이디 또는 비밀번호가 올바르지 않습니다.");
  }
  clearFailures(limitKey);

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
