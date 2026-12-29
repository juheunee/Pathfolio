// 관리자 권한 검사와 학사일정 조회, 등록, 수정, CSV 일괄 등록 API 통합 테스트(db:migrate, db:seed 적용 후 실행)
// 만든 일정은 제목 앞 "테스트 " 로 구분해 끝나면 삭제
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app } from "../src/app.js";
import { initPool, closePool, inTransaction } from "../src/db.js";

let server;
let baseUrl;
let admin;
let student;

async function api(token, method, path, body) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

async function login(loginId) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password: process.env.DEMO_PASSWORD }),
  });
  return (await res.json()).accessToken;
}

const event = (overrides = {}) => ({
  title: "테스트 트랙 선택 신청",
  category: "TRACK_SELECTION",
  startDate: "2030-11-04",
  endDate: "2030-11-08",
  targetGrade: 1,
  targetYear: 2030,
  targetTermCode: "2",
  ...overrides,
});

const cleanUp = () => inTransaction((conn) => conn.execute(`DELETE FROM academic_events WHERE title LIKE '테스트 %'`));

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  admin = await login("demo-admin");
  student = await login("demo-freshman");
  await cleanUp();
});

after(async () => {
  await cleanUp();
  server.close();
  await closePool();
});

test("관리자 API: 토큰 없으면 401, 학생 토큰이면 403, 관리자 토큰이면 201", async () => {
  assert.equal((await api(null, "POST", "/admin/academic-events", event())).status, 401);
  const denied = await api(student, "POST", "/admin/academic-events", event());
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, "FORBIDDEN");
  assert.equal((await api(student, "PATCH", "/admin/academic-events/1", { title: "테스트 바꿈" })).status, 403);

  const created = await api(admin, "POST", "/admin/academic-events", event());
  assert.equal(created.status, 201);
  assert.equal(typeof created.body.id, "string");
  assert.equal(created.body.startDate, "2030-11-04");
  assert.equal(created.body.isSample, false);
  assert.equal(created.body.description, null);
});

test("관리자가 등록, 수정한 일정이 학생 조회에 반영되고 기간, 학년 필터가 동작", async () => {
  const { body: created } = await api(admin, "POST", "/admin/academic-events", event({ title: "테스트 1학년 일정", startDate: "2031-11-04", endDate: "2031-11-08", targetYear: 2031 }));
  const { body: all } = await api(admin, "POST", "/admin/academic-events",
    event({ title: "테스트 전 학년 일정", targetGrade: null, startDate: "2031-12-01", endDate: "2031-12-03", targetYear: 2031 }));

  const list = async (qs) => (await api(student, "GET", `/academic-events?${qs}`)).body.items.map((e) => e.title);
  assert.deepEqual(await list("from=2031-11-01&to=2031-12-31"), ["테스트 1학년 일정", "테스트 전 학년 일정"]);
  // 학년 필터: 2학년이면 전 학년 대상만
  assert.deepEqual(await list("from=2031-11-01&to=2031-12-31&grade=2"), ["테스트 전 학년 일정"]);
  // 기간이 걸치기만 해도 포함(11/8 끝나는 일정을 11/8부터 조회)
  assert.deepEqual(await list("from=2031-11-08&to=2031-11-30"), ["테스트 1학년 일정"]);

  const patched = await api(admin, "PATCH", `/admin/academic-events/${created.id}`, { endDate: "2031-11-20", description: "트랙 선택 안내" });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.endDate, "2031-11-20");
  assert.equal(patched.body.title, "테스트 1학년 일정");
  assert.deepEqual(await list("from=2031-11-15&to=2031-11-30"), ["테스트 1학년 일정"]);

  // 대상 학기를 비우면 학기와 관계없는 일정
  const cleared = await api(admin, "PATCH", `/admin/academic-events/${all.id}`, { targetYear: null, targetTermCode: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.targetTermCode, null);
});

test("대상 재학 학기를 정한 일정은 그 학기가 걸친 학년에만 조회됨", async () => {
  const range = { targetGrade: null, targetSemesterFrom: 3, targetSemesterTo: 7 };
  const { status, body: created } = await api(admin, "POST", "/admin/academic-events",
    event({ title: "테스트 학기 범위", startDate: "2034-01-16", endDate: "2034-01-20", ...range }));
  assert.equal(status, 201);
  assert.deepEqual([created.targetSemesterFrom, created.targetSemesterTo], [3, 7]);
  const seen = async (grade) => (await api(student, "GET", `/academic-events?from=2034-01-01&to=2034-01-31&grade=${grade}`)).body.items.length;
  assert.deepEqual(await Promise.all([1, 2, 3, 4, 5].map(seen)), [0, 1, 1, 1, 0]);

  // 시작과 끝 중 하나만, 뒤바뀐 순서, 범위 밖, 학년과 함께 지정은 400
  for (const bad of [{ targetSemesterTo: null }, { targetSemesterFrom: 8 }, { targetSemesterTo: 9 }, { targetGrade: 3 }]) {
    assert.equal((await api(admin, "POST", "/admin/academic-events", event({ ...range, ...bad }))).status, 400);
    assert.equal((await api(admin, "PATCH", `/admin/academic-events/${created.id}`, bad)).status, 400);
  }
  const changed = await api(admin, "PATCH", `/admin/academic-events/${created.id}`, { targetGrade: 4, targetSemesterFrom: null, targetSemesterTo: null });
  assert.deepEqual([changed.status, changed.body.targetGrade, changed.body.targetSemesterFrom], [200, 4, null]);
});

test("CSV 의 대상 재학 학기는 3~7 또는 숫자 하나로 읽고, 잘못 적으면 한 번만 안내", async () => {
  const header = "제목,분류,시작일,종료일,대상 학년,대상 재학 학기\r\n";
  const row = (grade, semesters) => `테스트 학기 칸,비교과,2032-03-02,2032-03-03,${grade},${semesters}\r\n`;
  const { body } = await upload(header + row("", "3~7") + row("", "3 ~ 7학기") + row("", "8") + row("", "3-7") + row("", "7~3") + row("3", "3~7"), { dryRun: true });
  assert.deepEqual(body.rows.map((r) => r.status), ["NEW", "DUPLICATE", "NEW", "ERROR", "ERROR", "ERROR"]);
  assert.deepEqual([0, 2].map((i) => [body.rows[i].event.targetSemesterFrom, body.rows[i].event.targetSemesterTo]), [[3, 7], [8, 8]]);
  assert.deepEqual(body.rows[3].errors, ["대상 재학 학기: 3~7처럼 1~8 사이의 재학 학기로 입력하거나 비워 주세요."]);
  assert.match(body.rows[4].errors[0], /끝은 시작과/);
  assert.match(body.rows[5].errors[0], /둘 중 하나만/);
});

test("종료일이 시작일보다 앞서거나 대상 학기 연도와 구분 중 하나만 보내면 400", async () => {
  const backwards = await api(admin, "POST", "/admin/academic-events", event({ startDate: "2030-11-10", endDate: "2030-11-09" }));
  assert.equal(backwards.status, 400);
  assert.equal(backwards.body.error.details[0].field, "endDate");
  assert.equal((await api(admin, "POST", "/admin/academic-events", event({ targetTermCode: null }))).status, 400);
  assert.equal((await api(admin, "POST", "/admin/academic-events", event({ startDate: "2030-02-30" }))).status, 400);

  // 수정은 기존 값과 합쳐 검사(시작일 11/4 인 일정의 종료일만 앞당김)
  const { body: created } = await api(admin, "POST", "/admin/academic-events", event({ title: "테스트 수정 검사" }));
  assert.equal((await api(admin, "PATCH", `/admin/academic-events/${created.id}`, { endDate: "2030-11-01" })).status, 400);
  assert.equal((await api(admin, "PATCH", `/admin/academic-events/${created.id}`, { targetYear: null })).status, 400);
  assert.equal((await api(admin, "PATCH", `/admin/academic-events/${created.id}`, {})).status, 400);
  assert.equal((await api(student, "GET", "/academic-events?from=2030-12-01&to=2030-11-01")).status, 400);
});

test("없는 일정 수정은 404, 학사일정 조회는 로그인 필요", async () => {
  assert.equal((await api(admin, "PATCH", "/admin/academic-events/999999", { title: "테스트 없음" })).status, 404);
  assert.equal((await api(null, "GET", "/academic-events")).status, 401);
  const seeded = await api(student, "GET", "/academic-events?from=2027-01-01&to=2027-12-31");
  assert.ok(seeded.body.items.length >= 5);
  assert.ok(seeded.body.items.every((e) => typeof e.isSample === "boolean"));
});

test("시드의 수강신청, 트랙변경 신청 날짜는 학업이수가이드 달력과 같고 출처가 있음", async () => {
  const { body } = await api(student, "GET", "/academic-events?from=2026-11-01&to=2027-02-28");
  const find = (title) => body.items.find((e) => e.title === title);
  const registration = find("2027-1학기 수강신청");
  assert.deepEqual([registration.startDate, registration.endDate], ["2027-02-16", "2027-02-18"]);
  assert.deepEqual([registration.targetYear, registration.targetTermCode], [2027, "1"]);
  const change = find("트랙변경 신청");
  assert.deepEqual([change.startDate, change.endDate], ["2027-01-18", "2027-01-22"]);
  assert.deepEqual([change.targetSemesterFrom, change.targetSemesterTo], [3, 7]);
  for (const e of [registration, change]) {
    assert.equal(e.isSample, false);
    assert.ok(e.sourceNote);
  }
});

test("관리자가 삭제한 일정은 조회에서 빠지고, 학생 삭제는 403, 없는 일정 삭제는 404", async () => {
  const { body: created } = await api(admin, "POST", "/admin/academic-events",
    event({ title: "테스트 삭제 대상", startDate: "2032-03-02", endDate: "2032-03-06", targetYear: 2032 }));
  assert.equal((await api(student, "DELETE", `/admin/academic-events/${created.id}`)).status, 403);
  assert.equal((await api(admin, "DELETE", `/admin/academic-events/${created.id}`)).status, 204);
  const { body } = await api(student, "GET", "/academic-events?from=2032-01-01&to=2032-12-31");
  assert.deepEqual(body.items, []);
  assert.equal((await api(admin, "DELETE", `/admin/academic-events/${created.id}`)).status, 404);
});

const HEADER = "제목,분류,시작일,종료일,대상 학년,대상 연도,대상 학기,설명,출처,시연용";
const csv = (...lines) => [HEADER, ...lines].join("\r\n");

async function upload(content, { token = admin, dryRun = false, type = "text/csv" } = {}) {
  const res = await fetch(`${baseUrl}/admin/academic-events/imports${dryRun ? "?dryRun=true" : ""}`, {
    method: "POST",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": type },
    body: content,
  });
  return { status: res.status, body: await res.json() };
}
const titled = async (prefix) => (await api(admin, "GET", "/academic-events")).body.items.filter((e) => e.title.startsWith(prefix));

test("CSV 등록: 토큰 없으면 401, 학생이면 403", async () => {
  const content = csv("테스트 권한,수강신청,2031-02-16,2031-02-18,,,,,,");
  assert.equal((await upload(content, { token: null })).status, 401);
  assert.equal((await upload(content, { token: student })).status, 403);
  assert.equal((await titled("테스트 권한")).length, 0);
});

test("CSV 미리보기는 저장하지 않고, 등록하면 저장하며, 다시 올리면 건너뜀", async () => {
  const content = csv(
    '테스트 묶음 가,수강신청,2031-02-16,2031-02-18,2,2031,1학기,"쉼표, 있는 설명",학사 공지,',
    "테스트 묶음 나,기타 학사,2031. 3. 2.,2031/3/2,,,,,,o",
    "",
    "테스트 묶음 가,수강신청,2031-02-16,2031-02-18,2학년,2031년,1 학기,,,",
  );
  const preview = await upload(content, { dryRun: true });
  assert.equal(preview.status, 200);
  assert.deepEqual([preview.body.newCount, preview.body.duplicateCount, preview.body.errorCount], [2, 1, 0]);
  assert.deepEqual(preview.body.rows.map((r) => [r.row, r.status]), [[2, "NEW"], [3, "NEW"], [5, "DUPLICATE"]]);
  assert.equal((await titled("테스트 묶음")).length, 0);

  assert.deepEqual(await upload(content), { status: 201, body: { createdCount: 2, skippedCount: 1 } });
  const saved = (await titled("테스트 묶음")).map(({ id, ...e }) => e);
  assert.deepEqual(saved, [
    { title: "테스트 묶음 가", category: "REGISTRATION", startDate: "2031-02-16", endDate: "2031-02-18", targetGrade: 2, targetSemesterFrom: null, targetSemesterTo: null,
      targetYear: 2031, targetTermCode: "1", description: "쉼표, 있는 설명", sourceNote: "학사 공지", isSample: false },
    { title: "테스트 묶음 나", category: "OTHER", startDate: "2031-03-02", endDate: "2031-03-02", targetGrade: null, targetSemesterFrom: null, targetSemesterTo: null,
      targetYear: null, targetTermCode: null, description: null, sourceNote: null, isSample: true },
  ]);
  assert.deepEqual((await upload(content)).body, { createdCount: 0, skippedCount: 3 });
});

test("같은 CSV 를 동시에 등록해도 한 번만 저장", async () => {
  const content = csv("테스트 동시,비교과,2031-04-01,2031-04-02,,,,,,");
  const results = await Promise.all([upload(content), upload(content)]);
  assert.deepEqual(results.map((r) => r.body.createdCount).sort(), [0, 1]);
  assert.equal((await titled("테스트 동시")).length, 1);
});

test("잘못된 줄이 하나라도 있으면 줄 번호와 이유를 알리고 아무것도 저장하지 않음", async () => {
  const content = csv(
    "테스트 오류 정상,수강신청,2031-02-16,2031-02-18,,,,,,",
    "테스트 오류 순서,수강신청,2031-02-18,2031-02-16,,,,,,",
    ",없는 분류,2031-02-30,2031-03-01,9,2031,3학기,,,예",
    "테스트 오류 학기,비교과,2031-02-16,2031-02-18,,2031,,,,",
  );
  const { body } = await upload(content, { dryRun: true });
  assert.deepEqual([body.newCount, body.errorCount], [1, 3]);
  assert.deepEqual(body.rows[1].errors, ["종료일은 시작일과 같거나 뒤여야 합니다."]);
  assert.deepEqual(body.rows[2].errors.map((e) => e.split(":")[0]), ["제목", "분류", "시작일", "대상 학년", "대상 학기", "시연용"]);
  assert.match(body.rows[3].errors[0], /연도와 학기/);

  const rejected = await upload(content);
  assert.equal(rejected.status, 400);
  assert.deepEqual([...new Set(rejected.body.error.details.map((d) => d.field))], ["rows.3", "rows.4", "rows.5"]);
  assert.equal((await titled("테스트 오류")).length, 0);
});

test("한글 Excel 의 기본 CSV 저장 형식(CP949)도 읽음", async () => {
  // "제목,분류,시작일,종료일" 과 "테스트,비교과,2031-05-01,2031-05-02" 의 CP949 바이트
  const bytes = Buffer.from("c1a6b8f12cbad0b7f92cbdc3c0dbc0cf2cc1beb7e1c0cf0d0ac5d7bdbac6ae2cbaf1b1b3b0fa2c323033312d30352d30312c323033312d30352d30320d0a", "hex");
  const { status, body } = await upload(bytes, { dryRun: true });
  assert.equal(status, 200);
  assert.deepEqual([body.rows[0].title, body.rows[0].event.category], ["테스트", "EXTRACURRICULAR"]);
});

test("파일 자체가 잘못되면 이유를 알리고 400, 1MB 를 넘으면 413", async () => {
  const message = async (content, options) => {
    const { status, body } = await upload(content, { dryRun: true, ...options });
    assert.equal(status, 400);
    return body.error.message;
  };
  assert.match(await message("제목,시작일\r\n가,2031-01-01"), /필요한 칸이 없습니다: 분류, 종료일/);
  assert.match(await message(HEADER + ",메모\r\n"), /알 수 없는 칸이 있습니다: 메모/);
  assert.match(await message(HEADER), /등록할 일정이 없습니다/);
  assert.match(await message(""), /./);
  assert.match(await message(csv('"테스트 따옴표,수강신청')), /따옴표/);
  assert.match(await message(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe, 0x00, 0x80])), /읽을 수 없습니다/); // xlsx 를 그대로 올린 경우
  assert.match(await message(csv(...Array(501).fill("테스트 많음,비교과,2031-01-01,2031-01-01,,,,,,"))), /500건/);
  assert.match(await message(csv("테스트"), { type: "text/plain" }), /text\/csv/);
  assert.equal((await upload("가".repeat(400_000))).status, 413);
});

test("화면에서 받는 예시 파일은 그대로 올려도 오류가 없고 모두 시연용", async () => {
  const template = readFileSync(new URL("../../client/public/academic-events-template.csv", import.meta.url));
  const { body } = await upload(template, { dryRun: true });
  assert.equal(body.errorCount, 0);
  assert.ok(body.rows.length > 0 && body.rows.every((r) => r.event.isSample));
});
