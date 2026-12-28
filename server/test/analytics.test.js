// 관리자 홈 집계 API 통합 테스트(db:migrate, db:seed 적용 후 실행). 기댓값은 가상 학생 50명의 원본 데이터에서 따로 계산
// 다른 테스트가 로드맵을 만드는 시연 계정은 컴퓨터공학부라, 로드맵 수는 나머지 학부로 비교
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool } from "../src/db.js";
import { loadAcademicData } from "../db/academic-data.js";
import { buildDummyStudents } from "../db/dummy-students.js";

const data = loadAcademicData();
const dummy = buildDummyStudents(data);
const departmentOf = Object.fromEntries(data.tracks.map((t) => [t.code, t.department]));

let server;
let baseUrl;
let admin;
let departments;

async function get(path, token = admin) {
  const res = await fetch(baseUrl + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: await res.json() };
}

async function login(loginId) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password: process.env.DEMO_PASSWORD }),
  });
  return (await res.json()).accessToken;
}

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  admin = await login("demo-admin");
  departments = Object.fromEntries((await get("/departments")).body.items.map((d) => [d.name, d.id]));
});

after(async () => {
  server.close();
  await closePool();
});

test("집계 조회: 토큰 없으면 401, 학생이면 403", async () => {
  assert.equal((await get("/admin/analytics", null)).status, 401);
  assert.equal((await get("/admin/analytics", await login("demo-freshman"))).status, 403);
});

test("조건 없는 집계 대상은 관리자를 뺀 학생과 졸업생 전체", async () => {
  const { status, body } = await get("/admin/analytics");
  assert.equal(status, 200);
  assert.equal(body.accountCount, dummy.accounts.length + 3); // 시연 신입생, 재학생, 졸업생
  assert.equal(body.tracks.length, data.tracks.length);
  assert.equal(body.isSample, true);
});

test("학부 조건의 계정, 트랙, 조합, 공개 범위 수가 원본 데이터와 같음", async () => {
  for (const name of ["사회과학부", "ICT디자인학부", "기계전자공학부"]) {
    const { body } = await get(`/admin/analytics?departmentId=${departments[name]}`);
    const owners = new Set(dummy.accounts.filter((a) => a.department === name).map((a) => a.loginId));
    const maps = dummy.roadmaps.filter((r) => owners.has(r.owner));
    const same = maps.filter((r) => departmentOf[r.tracks[0]] === departmentOf[r.tracks[1]]).length;

    assert.equal(body.accountCount, owners.size);
    assert.equal(body.ownerCount, new Set(maps.map((r) => r.owner)).size);
    assert.equal(body.roadmapCount, maps.length);
    assert.equal(body.representativeCount, maps.filter((r) => r.isRepresentative).length);
    assert.deepEqual(body.combinations, { sameDepartment: same, differentDepartment: maps.length - same });
    for (const [visibility, count] of Object.entries(body.visibility)) {
      assert.equal(count, maps.filter((r) => r.visibility === visibility).length, `${name} ${visibility}`);
    }
    for (const t of data.tracks) {
      const row = body.tracks.find((r) => r.name === t.name);
      assert.equal(row.primaryCount, maps.filter((r) => r.tracks[0] === t.code).length, `${name} ${t.name} 1트랙`);
      assert.equal(row.secondaryCount, maps.filter((r) => r.tracks[1] === t.code).length, `${name} ${t.name} 2트랙`);
    }
    const totals = body.tracks.map((t) => t.primaryCount + t.secondaryCount);
    assert.deepEqual(totals, totals.toSorted((a, b) => b - a));
  }
});

test("학년 조건: 졸업생은 ALUMNI 로 따로 세고 학년별 인원과 겹치지 않음", async () => {
  const counts = [];
  for (const grade of ["1", "2", "3", "4", "ALUMNI"]) counts.push((await get(`/admin/analytics?gradeLevel=${grade}`)).body.accountCount);
  // 가상 학생 학년별 10명씩 + 시연 신입생(1), 재학생(3) / 졸업생은 가상 졸업생(기본 10, 진로 보충 40) + 시연 졸업생
  const alumni = dummy.accounts.filter((a) => a.role === "ALUMNI").length;
  assert.deepEqual(counts, [11, 10, 11, 10, alumni + 1]);
});

test("대상이 5명 미만이면 안내 값만 보내고 숫자는 보내지 않음", async () => {
  const { status, body } = await get(`/admin/analytics?departmentId=${departments["기계전자공학부"]}&gradeLevel=2`);
  assert.equal(status, 200);
  assert.deepEqual(body, { isHidden: true, minAccounts: 5 });
});

test("집계 응답에 이름, 로그인 ID, 이메일, 성적 칸이 없음", async () => {
  const { body } = await get("/admin/analytics");
  assert.deepEqual(Object.keys(body).sort(), ["accountCount", "combinations", "isHidden", "isSample", "ownerCount", "representativeCount", "roadmapCount", "tracks", "visibility"]);
  assert.deepEqual(Object.keys(body.tracks[0]).sort(), ["departmentName", "id", "name", "primaryCount", "secondaryCount"]);
  const text = JSON.stringify(body);
  for (const a of dummy.accounts) assert.ok(!text.includes(a.loginId) && !text.includes(a.displayName));
});

// 파일 응답: 상태, 형식, 원본 바이트
async function getFile(query, token = admin) {
  const res = await fetch(`${baseUrl}/admin/analytics/export?${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, type: res.headers.get("content-type"), bytes: Buffer.from(await res.arrayBuffer()) };
}

test("내보내기: 토큰 없으면 401, 학생이면 403", async () => {
  assert.equal((await getFile("format=csv", null)).status, 401);
  assert.equal((await getFile("format=csv", await login("demo-freshman"))).status, 403);
});

test("CSV 에는 선택한 조건과 화면 집계와 같은 숫자가 들어감", async () => {
  const condition = `departmentId=${departments["사회과학부"]}`;
  const { body } = await get(`/admin/analytics?${condition}`);
  const { status, type, bytes } = await getFile(`format=csv&${condition}`);
  assert.equal(status, 200);
  assert.match(type, /^text\/csv/);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // Excel 한글 표시용 BOM

  const lines = bytes.toString("utf8").slice(1).trimEnd().split("\r\n");
  assert.equal(lines[0], "구분,항목,세부,값");
  for (const line of [
    "조건,학부,,사회과학부", "조건,학년,,전체", "안내,시연용 가상 데이터,,포함",
    `요약,대상 계정,,${body.accountCount}`, `요약,전체 로드맵,,${body.roadmapCount}`,
    `트랙 조합,같은 학부 조합,,${body.combinations.sameDepartment}`, `공개 범위,친구 공개,,${body.visibility.FRIENDS}`,
    ...body.tracks.flatMap((t) => [`트랙별,${t.name},1트랙,${t.primaryCount}`, `트랙별,${t.name},2트랙,${t.secondaryCount}`]),
  ]) assert.ok(lines.includes(line), line);
});

test("Excel 은 xlsx 파일로 응답", async () => {
  const { status, type, bytes } = await getFile("format=xlsx&gradeLevel=ALUMNI");
  assert.equal(status, 200);
  assert.match(type, /spreadsheetml\.sheet/);
  assert.equal(bytes.subarray(0, 2).toString(), "PK"); // xlsx 는 zip 형식
});

test("내보낸 CSV 에 이름, 로그인 ID 가 없음", async () => {
  const text = (await getFile("format=csv")).bytes.toString("utf8");
  for (const a of dummy.accounts) assert.ok(!text.includes(a.loginId) && !text.includes(a.displayName));
});

test("대상이 5명 미만이면 파일을 만들지 않고 422", async () => {
  for (const format of ["csv", "xlsx"]) {
    const { status, bytes } = await getFile(`format=${format}&departmentId=${departments["기계전자공학부"]}&gradeLevel=2`);
    assert.equal(status, 422);
    assert.equal(JSON.parse(bytes).error.code, "TOO_FEW_ACCOUNTS");
  }
});

test("파일 형식이 없거나 지원하지 않으면 400", async () => {
  assert.equal((await getFile("")).status, 400);
  assert.equal((await getFile("format=pdf")).status, 400);
});

test("잘못된 학부 ID나 학년은 400", async () => {
  assert.equal((await get("/admin/analytics?departmentId=abc")).status, 400);
  assert.equal((await get("/admin/analytics?gradeLevel=5")).status, 400);
});
