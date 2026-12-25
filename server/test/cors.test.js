// CORS 허용 주소 테스트: DB 없이 app 만 띄워 응답 헤더 확인
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

// app.js 가 읽기 전에 허용 주소를 정해야 해서 동적 import
process.env.CLIENT_ORIGIN = "https://pathfolio.example, http://localhost:5173";
const { app } = await import("../src/app.js");

let server;
let baseUrl;
before(() => new Promise((resolve) => {
  server = app.listen(0, () => {
    baseUrl = `http://localhost:${server.address().port}/api/v1`;
    resolve();
  });
}));
after(() => server.close());

const allowedOrigin = async (origin) =>
  (await fetch(`${baseUrl}/health`, { headers: { Origin: origin } })).headers.get("access-control-allow-origin");

test("CLIENT_ORIGIN 에 쉼표로 적은 주소는 모두 허용하고, 목록에 없는 주소는 허용 헤더를 주지 않음", async () => {
  assert.equal(await allowedOrigin("https://pathfolio.example"), "https://pathfolio.example");
  assert.equal(await allowedOrigin("http://localhost:5173"), "http://localhost:5173");
  assert.equal(await allowedOrigin("https://example.com"), null);
});
