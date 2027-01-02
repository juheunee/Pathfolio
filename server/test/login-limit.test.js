// 로그인 시도 제한, 상태 확인 주소 통합 테스트(로컬 Oracle 에 db:migrate, db:seed 적용 후 실행)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool } from "../src/db.js";
import { LOCK_MS, MAX_FAILURES, addFailure, checkLock } from "../src/login-limit.js";

let server;
let baseUrl;

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
});

after(async () => {
  server.close();
  await closePool();
});

// 접속 위치는 배포 서버와 같은 헤더로 구분
const login = (loginId, password, ip) =>
  fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
    body: JSON.stringify({ loginId, password }),
  });
const right = process.env.DEMO_PASSWORD;
const failTimes = async (n, loginId, ip) => {
  for (let i = 0; i < n; i++) assert.equal((await login(loginId, "wrong", ip)).status, 401);
};

test("같은 접속 위치에서 10번 틀리면 맞는 비밀번호도 429, 다른 접속 위치와 다른 계정은 로그인됨", async () => {
  await failTimes(MAX_FAILURES, "demo-alumni", "10.0.0.1");
  const res = await login("demo-alumni", right, "10.0.0.1");
  assert.equal(res.status, 429);
  const { error } = await res.json();
  assert.equal(error.code, "RATE_LIMITED");
  assert.match(error.message, /5분 뒤에/);
  assert.equal((await login("demo-alumni", right, "10.0.0.2")).status, 200);
  assert.equal((await login("demo-freshman", right, "10.0.0.1")).status, 200);
});

test("9번 틀린 뒤 로그인하면 틀린 횟수를 처음부터 다시 셈", async () => {
  await failTimes(MAX_FAILURES - 1, "demo-enrolled", "10.0.0.3");
  assert.equal((await login("demo-enrolled", right, "10.0.0.3")).status, 200);
  await failTimes(MAX_FAILURES - 1, "demo-enrolled", "10.0.0.3");
  assert.equal((await login("demo-enrolled", right, "10.0.0.3")).status, 200);
});

test("없는 아이디도 똑같이 제한해 아이디 존재 여부를 알 수 없음", async () => {
  await failTimes(MAX_FAILURES, "no-such-user", "10.0.0.4");
  assert.equal((await login("no-such-user", "wrong", "10.0.0.4")).status, 429);
});

test("틀린 요청을 한꺼번에 보내도 10번까지만 비밀번호를 확인해 줌", async () => {
  const all = await Promise.all(Array.from({ length: 15 }, () => login("demo-alumni", "wrong", "10.0.0.5")));
  assert.equal(all.filter((r) => r.status === 401).length, MAX_FAILURES);
  assert.equal(all.filter((r) => r.status === 429).length, 5);
});

test("마지막 실패 뒤 5분이 지나면 다시 시도할 수 있음", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  for (let i = 0; i < MAX_FAILURES; i++) addFailure("k");
  t.mock.timers.tick(LOCK_MS - 1);
  assert.throws(() => checkLock("k"), { status: 429 });
  t.mock.timers.tick(1);
  assert.doesNotThrow(() => checkLock("k"));
});

test("DB 확인 주소는 로그인 없이 200, 서버 종류 헤더는 없음", async () => {
  const res = await fetch(`${baseUrl}/health/db`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "ok");
  assert.equal(res.headers.get("x-powered-by"), null);
});
