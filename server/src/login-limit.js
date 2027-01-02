// 로그인 시도 제한: 같은 아이디와 같은 접속 위치에서 계속 틀리면 잠시 막음
// 아이디만 보면 다른 사람이 일부러 틀려 계정을 잠글 수 있어 접속 위치까지 함께 사용
import { HttpError } from "./errors.js";

export const MAX_FAILURES = 10;
export const LOCK_MS = 5 * 60_000;

// shortcut: 서버 메모리에 저장해 다시 시작하면 초기화되고 서버 간 공유 안 됨. 서버를 여러 대로 늘리면 DB 나 Redis 로 이동
const failures = new Map();

// 마지막 실패 뒤 LOCK_MS 가 지나면 기록 삭제
export function addFailure(key) {
  const entry = failures.get(key) ?? { count: 0, timer: setTimeout(() => failures.delete(key), LOCK_MS).unref() };
  entry.count++;
  entry.until = Date.now() + LOCK_MS;
  entry.timer.refresh();
  failures.set(key, entry);
}

export function checkLock(key) {
  const entry = failures.get(key);
  if (!entry || entry.count < MAX_FAILURES) return;
  const minutes = Math.max(1, Math.ceil((entry.until - Date.now()) / 60_000));
  throw new HttpError(429, "RATE_LIMITED", `로그인을 여러 번 실패했습니다. ${minutes}분 뒤에 다시 시도해 주세요.`);
}

export function clearFailures(key) {
  clearTimeout(failures.get(key)?.timer);
  failures.delete(key);
}
