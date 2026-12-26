// 오류 응답 모양 통일: { error: { code, message, details? } }
import { z } from "zod";

// 입력 검사 기본 메시지를 한국어로
z.config(z.locales.ko());

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, "INVALID_REQUEST", message, details);
export const unauthorized = (message = "로그인이 필요합니다.") => new HttpError(401, "UNAUTHENTICATED", message);
// 로그인은 했지만 역할상 허용되지 않는 작업(학생의 관리자 API 요청 등)
export const forbidden = (message = "권한이 없습니다.") => new HttpError(403, "FORBIDDEN", message);
export const notFound = (message = "찾을 수 없습니다.") => new HttpError(404, "NOT_FOUND", message);
export const conflict = (code, message, details) => new HttpError(409, code, message, details);
// 형식은 맞지만 학사 규칙에 맞지 않는 요청(개설 학기 불일치, 재수강 불가 등)
export const unprocessable = (code, message, details) => new HttpError(422, code, message, details);

// 등록되지 않은 주소로 요청했을 때
export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `없는 API 입니다: ${req.method} ${req.path}` } });
}

// 모든 오류가 모이는 곳
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "INVALID_REQUEST", message: "JSON 형식이 올바르지 않습니다." } });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "보낸 내용이 너무 큽니다. 크기를 줄여 다시 시도해 주세요." } });
  }
  console.error(err);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "서버 오류가 발생했습니다." } });
}

// zod 검사 결과를 400 오류로 바꿈
export function parseOrThrow(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    throw badRequest("입력값을 확인해 주세요.", details);
  }
  return result.data;
}