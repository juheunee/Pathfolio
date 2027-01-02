// DB 에 연결할 수 없을 때의 상태 확인과 요청 기록 테스트: 연결 풀 없이 app 만 실행
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";

let server;
let baseUrl;
before(() => new Promise((resolve) => {
  server = app.listen(0, () => {
    baseUrl = `http://localhost:${server.address().port}/api/v1`;
    resolve();
  });
}));
after(() => server.close());

test("DB 에 연결할 수 없어도 서버 확인은 200, DB 확인은 503", async () => {
  assert.equal((await fetch(`${baseUrl}/health`)).status, 200);
  const res = await fetch(`${baseUrl}/health/db`);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, "DB_UNAVAILABLE");
});

test("실패한 요청은 주소 종류와 결과만 기록하고 번호, 검색어는 남기지 않음. 정상 요청은 기록 안 함", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
  await fetch(`${baseUrl}/health?name=secret`);
  // 로그인 요청은 DB 조회에서 실패해 500
  await fetch(`${baseUrl}/auth/login?name=secret`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId: "demo-enrolled", password: "hidden" }),
  });
  const lines = warn.mock.calls.map((c) => c.arguments[0]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^\[요청\] POST \/api\/v1\/auth\/login 500 \d+ms$/);
});
