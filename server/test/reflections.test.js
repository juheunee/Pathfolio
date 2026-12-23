import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool } from "../src/db.js";
import { groupTerms } from "../src/routes/reflections.js";

let server;
let base;
before(async () => {
  await initPool();
  server = app.listen(0);
  base = "http://localhost:" + server.address().port + "/api/v1";
});
after(async () => {
  server?.close();
  await closePool();
});

async function headers(loginId) {
  const r = await fetch(base + "/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password: process.env.DEMO_PASSWORD }),
  });
  assert.equal(r.status, 200);
  return { Authorization: "Bearer " + (await r.json()).accessToken, "Content-Type": "application/json" };
}

test("공개 설정과 원장 결과가 모두 있어야 작성 가능하며 이전 성적은 그대로 유지", () => {
  const row = { id: 1, courseId: 3, takenYear: 2025, termCode: "1", gradeLetter: "F" };
  const released = new Set(["2025/1", "2025/2"]);
  const [first, second] = groupTerms([row, { ...row, id: 2, termCode: "2", gradeLetter: "B0" }], [], released);
  assert.equal(first.recordResults[0].status, "FAILED");
  assert.equal(second.canWrite, true);
  assert.equal(groupTerms([row], [], new Set())[0].canWrite, false);
  assert.equal(groupTerms([row, { ...row, id: 4, gradeLetter: null }], [], released)[0].canWrite, false);
  assert.equal(groupTerms([], [{ academicYear: 2025, termCode: "1", satisfaction: 3 }], released)[0].canWrite, false);
});

test("미인증·관리자 차단과 학생 본인 목록 및 상세 일치", async () => {
  const url = base + "/me/reflections";
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { headers: await headers("demo-admin") })).status, 403);
  const auth = await headers("demo-enrolled");
  const response = await fetch(url, { headers: auth });
  assert.match(response.headers.get("cache-control"), /no-store/);
  const { items } = await response.json();
  const first = items[0];
  const path = url + "/" + first.academicYear + "/" + first.termCode;
  assert.deepEqual(await (await fetch(path, { headers: auth })).json(), first);
  const data = { satisfaction: 3, wentWell: "학습", nextChange: "복습" };
  for (const invalid of [{ satisfaction: 0 }, { satisfaction: 2.5 }, { wentWell: "  " },
    { nextChange: "가".repeat(501) }, { accountId: "1" }]) {
    const res = await fetch(path, { method: "PUT", headers: auth, body: JSON.stringify({ ...data, ...invalid }) });
    assert.equal(res.status, 400);
  }
});
