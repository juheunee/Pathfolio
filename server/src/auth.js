// 로그인 토큰(JWT) 생성 및 확인, 화면 모드 계산
import jwt from "jsonwebtoken";
import { query } from "./db.js";
import { forbidden, unauthorized } from "./errors.js";

const TOKEN_LIFETIME = "8h";

export function signToken(accountId) {
  return jwt.sign({ sub: String(accountId) }, process.env.JWT_SECRET, { expiresIn: TOKEN_LIFETIME });
}

// 학적 기준 기본 모드: 졸업생은 취준생, 1학년은 신입생, 그 외 학생은 재학생, 관리자는 모드 없음
export function defaultMode({ role, gradeLevel }) {
  if (role === "ADMIN") return null;
  if (role === "ALUMNI") return "JOB_SEEKER";
  return gradeLevel === 1 ? "FRESHMAN" : "ENROLLED";
}

// 프로필 수동 전환 값이 있으면 그 모드, 없으면 기본 모드
export function effectiveMode(account) {
  return account.role === "ADMIN" ? null : (account.modeOverride ?? defaultMode(account));
}

// 로그인이 필요한 API 앞에 붙이는 검사. 이후 코드는 req.accountId 로 본인 데이터만 다룸
export async function requireAuth(req, res, next) {
  const header = req.get("Authorization") ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw unauthorized("로그인이 만료되었거나 올바르지 않습니다. 다시 로그인해 주세요.");
  }

  // 토큰 발급 뒤 삭제, 비활성화된 계정 차단
  const [account] = await query(
    `SELECT id AS "id", role AS "role" FROM accounts WHERE id = :id AND status = 'ACTIVE'`,
    { id: Number(payload.sub) },
  );
  if (!account) throw unauthorized();

  req.accountId = account.id;
  req.role = account.role;
  next();
}

// 관리자 API 앞에 requireAuth 다음으로 붙이는 검사. 화면이 보낸 값이 아닌 DB 역할(req.role)로 판단
export function requireAdmin(req, res, next) {
  if (req.role !== "ADMIN") throw forbidden("관리자만 사용할 수 있습니다.");
  next();
}
