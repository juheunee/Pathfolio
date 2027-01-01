// 학사 조회 API, 로드맵 배치 검사(plan-check)와 카드 저장 검사 통합 테스트(db:migrate, db:seed 적용 후 실행)
// 다른 테스트와 동시에 돌므로 demo-enrolled 로 이 파일이 만든 로드맵만 지움
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initPool, closePool, inTransaction, query } from "../src/db.js";

let server;
let baseUrl;
let enrolled;
let freshman;
const created = [];
const course = {};
const track = {};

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

async function newRoadmap(token) {
  const { status, body } = await api(token, "POST", "/roadmaps", {
    title: "배치 검사 테스트",
    primaryTrackId: track.MOBILE,
    secondaryTrackId: track.WEB,
  });
  assert.equal(status, 201);
  created.push([token, body.id]);
  return body;
}
const termOf = (roadmap, planYear, termCode) => roadmap.terms.find((t) => t.planYear === planYear && t.termCode === termCode).id;
const addCourse = (token, roadmapId, termId, code, isRetake) =>
  api(token, "POST", `/roadmaps/${roadmapId}/items`, { termId, kind: "COURSE", courseId: course[code], isRetake });

before(async () => {
  await initPool();
  server = app.listen(0);
  baseUrl = `http://localhost:${server.address().port}/api/v1`;
  enrolled = await login("demo-enrolled");
  freshman = await login("demo-freshman");
  for (const r of await query(`SELECT code AS "code", id AS "id" FROM courses`)) course[r.code] = String(r.id);
  for (const r of await query(`SELECT code AS "code", id AS "id" FROM tracks`)) track[r.code] = String(r.id);
});

after(async () => {
  for (const [token, id] of created) await api(token, "DELETE", `/roadmaps/${id}`);
  server.close();
  await closePool();
});

test("학사 조회 API 는 로그인이 필요하고, 없는 주소는 여전히 404", async () => {
  assert.equal((await api(null, "GET", "/tracks")).status, 401);
  assert.equal((await api(enrolled, "GET", "/no-such-api")).status, 404);
});

test("학부와 트랙 목록, 트랙 한 개", async () => {
  const deps = await api(enrolled, "GET", "/departments");
  assert.equal(deps.status, 200);
  const cse = deps.body.items.find((d) => d.name === "컴퓨터공학부");
  assert.equal(cse.collegeName, "IT공과대학");
  assert.ok(cse.trackCount >= 2);

  const all = await api(enrolled, "GET", "/tracks");
  assert.ok(all.body.items.some((t) => t.code === "BA"));
  const onlyCse = await api(enrolled, "GET", `/tracks?departmentId=${cse.id}`);
  assert.ok(onlyCse.body.items.length > 0);
  assert.ok(onlyCse.body.items.every((t) => t.department.id === cse.id));

  const mobile = await api(enrolled, "GET", `/tracks/${track.MOBILE}`);
  assert.equal(mobile.body.name, "모바일소프트웨어트랙");
  assert.equal(mobile.body.department.name, "컴퓨터공학부");
  // 학과 둘러보기 카드의 한 줄 소개는 10개 트랙 모두 있음(학교 트랙 홈페이지 요약)
  assert.match(mobile.body.educationGoal, /모바일 소프트웨어 개발자/);
  assert.ok(all.body.items.every((t) => t.educationGoal));
  assert.equal((await api(enrolled, "GET", "/tracks/999999")).status, 404);
});

test("트랙 분석: 인정 구분별 과목과 내 이수 기록", async () => {
  const { status, body } = await api(enrolled, "GET", `/tracks/${track.MOBILE}/courses`);
  assert.equal(status, 200);
  assert.equal(body.catalogYear, 2026);
  const cte = body.items.find((c) => c.code === "CTE0001");
  assert.equal(cte.recognitionCategory, "MAJOR_BASIC");
  assert.equal(cte.myRecord.gradeLetter, "A0");
  const adv = body.items.find((c) => c.code === "V021006");
  assert.deepEqual(
    adv.offeredTerms.map((o) => [o.termCode, o.academicYear]),
    [["2", null], ["2", 2024], ["2", 2025], ["2", 2026]],
  );
  // 기초 → 필수 → 선택 순서
  const order = { MAJOR_BASIC: 1, MAJOR_REQUIRED: 2, MAJOR_ELECTIVE: 3 };
  const seq = body.items.map((c) => order[c.recognitionCategory]);
  assert.deepEqual(seq, [...seq].sort((a, b) => a - b));
});

test("과목 검색: 교양 구분으로 찾고 배분이수 영역을 함께 받음", async () => {
  const required = await api(enrolled, "GET", "/courses?category=LIBERAL_REQUIRED");
  assert.deepEqual(
    required.body.items.map((c) => c.code).sort(),
    ["GEN0924", "GEN0925", "GEN0926", "REQ0311", "REQ0312", "REQ0313", "REQ0421", "REQ0422", "REQ0423"],
  );
  const history = await api(enrolled, "GET", `/courses?category=LIBERAL_DISTRIBUTION&query=${encodeURIComponent("사건으로 본")}`);
  assert.deepEqual(history.body.items.map((c) => [c.code, c.liberalCategory, c.liberalArea]), [["GEN0740", "LIBERAL_DISTRIBUTION", "인문학적 상상력"]]);
  const major = await api(enrolled, "GET", "/courses?query=CTE0001");
  assert.deepEqual([major.body.items[0].liberalCategory, major.body.items[0].liberalArea], [null, null]);
  assert.equal((await api(enrolled, "GET", `/courses?trackId=${track.WEB}&category=LIBERAL_REQUIRED`)).body.items.length, 0);
});

test("과목 검색: 선택필수교양 영역으로 찾고, 목록에 없는 영역은 400", async () => {
  const area = encodeURIComponent("과학기술 상상력");
  const { body } = await api(enrolled, "GET", `/courses?category=LIBERAL_DISTRIBUTION&liberalArea=${area}&limit=50`);
  assert.equal(body.items.length, 26);
  assert.ok(body.items.every((c) => c.liberalCategory === "LIBERAL_DISTRIBUTION" && c.liberalArea === "과학기술 상상력"));
  assert.equal((await api(enrolled, "GET", `/courses?liberalArea=${encodeURIComponent("없는 영역")}`)).status, 400);
});

test("과목 검색: 1, 2학기는 개설 기록이 있는 과목만, 계절학기와 상상더학기는 거르지 않음", async () => {
  const search = async (termCode) => {
    const items = [];
    let cursor = "";
    do {
      const { body } = await api(enrolled, "GET", `/courses?limit=50${termCode ? `&termCode=${termCode}` : ""}${cursor && `&cursor=${cursor}`}`);
      items.push(...body.items);
      cursor = body.nextCursor ?? "";
    } while (cursor);
    return items;
  };
  const all = await search();
  const offeredIn = (termCode) =>
    all.filter((c) => c.offeredTerms.length === 0 || c.offeredTerms.some((o) => o.termCode === termCode)).map((c) => c.code);
  const [first, second, summer, sangsang] = await Promise.all(["1", "2", "SUMMER", "SANGSANG"].map(search));

  assert.deepEqual(first.map((c) => c.code), offeredIn("1"));
  assert.deepEqual(second.map((c) => c.code), offeredIn("2"));
  assert.ok(first.length < all.length && second.length < all.length);
  // CTE0001 은 1, 2학기 기록이 모두 있어 양쪽에 나옴
  for (const items of [first, second]) assert.equal(items.find((c) => c.code === "CTE0001").offeringStatus, "OFFERED");
  assert.equal(summer.length, all.length);
  assert.equal(sangsang.length, all.length);
  assert.equal(summer.find((c) => c.code === "CTE0001").offeringStatus, "UNKNOWN");
});

test("과목 검색: 이름, 트랙·구분, 학기 개설 여부, 커서 페이지", async () => {
  const byName = await api(enrolled, "GET", `/courses?query=${encodeURIComponent("웹프로")}`);
  assert.ok(byName.body.items.some((c) => c.code === "V024003"));
  assert.ok(byName.body.items.every((c) => c.name.includes("웹프로")));

  const required = await api(enrolled, "GET", `/courses?trackId=${track.WEB}&category=MAJOR_REQUIRED`);
  assert.ok(required.body.items.length > 0);
  assert.ok(
    required.body.items.every((c) => c.recognitions.some((r) => r.trackId === track.WEB && r.category === "MAJOR_REQUIRED")),
  );

  // 권장 학년은 트랙별 인정 규칙 값(웹공학 전필 V024003 은 2학년), 책자에 표시가 없는 융합교과목은 null
  const web = byName.body.items.find((c) => c.code === "V024003").recognitions.find((r) => r.trackId === track.WEB);
  assert.equal(web.recommendedYear, 2);
  const fusion = (await api(enrolled, "GET", "/courses?query=M020046")).body.items.find((c) => c.code === "M020046");
  assert.ok(fusion.recognitions.length > 0 && fusion.recognitions.every((r) => r.recommendedYear === null));

  // 해마다 2학기에만 열리는 V021006 은 2학기 검색에만 나옴
  const first = await api(enrolled, "GET", "/courses?termCode=1&limit=50");
  assert.ok(!first.body.items.some((c) => c.code === "V021006"));
  const second = await api(enrolled, "GET", "/courses?termCode=2&limit=50");
  assert.equal(second.body.items.find((c) => c.code === "V021006").offeringStatus, "OFFERED");

  const page1 = await api(enrolled, "GET", "/courses?limit=5");
  assert.equal(page1.body.items.length, 5);
  assert.ok(page1.body.nextCursor);
  // 전체 개수는 쪽과 관계없이 같고, 조건을 주면 그 조건에 맞는 과목만 셈
  assert.ok(page1.body.totalCount > 5);
  assert.ok(required.body.totalCount >= required.body.items.length && required.body.totalCount < page1.body.totalCount);
  const page2 = await api(enrolled, "GET", `/courses?limit=5&cursor=${page1.body.nextCursor}`);
  assert.equal(page2.body.totalCount, page1.body.totalCount);
  assert.equal(byName.body.totalCount, byName.body.items.length);
  const ids1 = new Set(page1.body.items.map((c) => c.id));
  assert.ok(page2.body.items.every((c) => !ids1.has(c.id)));

  assert.equal((await api(enrolled, "GET", "/courses?termCode=FALL")).status, 400);
});

test("비교과 프로그램 목록: 이름, 카테고리로 거르고 그 id 로 카드 추가", async () => {
  assert.equal((await api(null, "GET", "/extracurricular-programs")).status, 401);
  const all = await api(enrolled, "GET", "/extracurricular-programs");
  assert.equal(all.status, 200);
  const program = all.body.items.find((p) => p.name === "진로 설계 특강");
  assert.deepEqual(Object.keys(program).sort(), [
    "categoryId", "categoryName", "id", "isSample", "name", "offeredTerm", "points", "sourceNote",
  ]);
  assert.deepEqual([program.isSample, program.points, program.offeredTerm], [true, 30, "1"]);

  const byCategory = await api(enrolled, "GET", `/extracurricular-programs?categoryId=${program.categoryId}`);
  assert.ok(byCategory.body.items.some((p) => p.id === program.id));
  assert.ok(byCategory.body.items.length < all.body.items.length);
  assert.ok(byCategory.body.items.every((p) => p.categoryId === program.categoryId));
  const byName = await api(enrolled, "GET", `/extracurricular-programs?query=${encodeURIComponent("설계 특강")}`);
  assert.deepEqual(byName.body.items.map((p) => p.id), [program.id]);
  assert.equal((await api(enrolled, "GET", "/extracurricular-programs?categoryId=abc")).status, 400);

  const roadmap = await newRoadmap(enrolled);
  const card = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/items`, {
    termId: termOf(roadmap, 1, "1"), kind: "EXTRACURRICULAR", programId: program.id,
  });
  assert.equal(card.status, 201);
  assert.equal(card.body.programId, program.id);
});

test("학사제도 목록: 등록된 제도를 유형, 설명, 출처와 함께 반환", async () => {
  assert.equal((await api(null, "GET", "/academic-programs")).status, 401);
  const name = `목록 테스트 제도 ${Date.now()}`;
  await inTransaction((conn) =>
    conn.execute(
      `INSERT INTO academic_programs (name, program_type, description, is_sample, source_note)
       VALUES (:name, 'TEST', '설명', TRUE, '출처')`,
      { name },
    ),
  );
  try {
    const { status, body } = await api(enrolled, "GET", "/academic-programs");
    assert.equal(status, 200);
    const { id, ...rest } = body.items.find((p) => p.name === name);
    assert.equal(typeof id, "string");
    assert.deepEqual(rest, { name, programType: "TEST", description: "설명", isSample: true, sourceNote: "출처" });
  } finally {
    await inTransaction((conn) => conn.execute(`DELETE FROM academic_programs WHERE name = :name`, { name }));
  }
});

test("직무 목록의 id 로 공개 로드맵을 거름", async () => {
  assert.equal((await api(null, "GET", "/jobs")).status, 401);
  const { status, body } = await api(enrolled, "GET", "/jobs");
  assert.equal(status, 200);
  const job = body.items.find((j) => j.name === "모바일 앱 개발자");
  assert.deepEqual(job, { id: job.id, name: "모바일 앱 개발자", category: "IT", isSample: true });
  const found = await api(enrolled, "GET", `/public/roadmaps?jobId=${job.id}`);
  assert.ok(found.body.items.length > 0);
  assert.ok(found.body.items.every((r) => r.job.id === job.id));
});

test("1·2트랙 조합 비교", async () => {
  const { status, body } = await api(
    enrolled,
    "GET",
    `/track-comparisons?firstTrackId=${track.MOBILE}&secondTrackId=${track.WEB}`,
  );
  assert.equal(status, 200);
  assert.equal(body.sameDepartment, true);
  assert.equal(body.sameCollege, true);
  assert.ok(body.sharedCourses.some((c) => c.code === "V020004"));
  assert.equal(body.first.byCategory.MAJOR_BASIC.courses[0].code, "CTE0001");
  assert.ok(body.trackRequirements.some((r) => r.targetKey === "TOTAL" && r.requiredValue === 39));
  assert.equal(body.firstTrackAllowed, true); // 재학생 계정은 컴퓨터공학부(IT공과대학)

  const cross = await api(enrolled, "GET", `/track-comparisons?firstTrackId=${track.WEB}&secondTrackId=${track.BA}`);
  assert.equal(cross.body.sameDepartment, false);
  assert.equal(cross.body.sameCollege, false);

  const same = await api(enrolled, "GET", `/track-comparisons?firstTrackId=${track.WEB}&secondTrackId=${track.WEB}`);
  assert.equal(same.status, 400);
});

test("조합 비교: 2022학번 졸업생도 17학번 이후 트랙 졸업 요건(트랙당 39학점)을 받음", async () => {
  const alumni = await login("demo-alumni");
  const { status, body } = await api(
    alumni,
    "GET",
    `/track-comparisons?firstTrackId=${track.MOBILE}&secondTrackId=${track.WEB}`,
  );
  assert.equal(status, 200);
  assert.ok(body.trackRequirements.every((r) => r.admissionYearFrom === 2017));
  assert.ok(body.trackRequirements.some((r) => r.targetKey === "TOTAL" && r.requiredValue === 39));
});

test("plan-check 와 카드 저장: 개설 학기, 이수 기록, 재수강, 중복", async () => {
  const roadmap = await newRoadmap(enrolled);
  const y1t1 = termOf(roadmap, 1, "1");
  const y1t2 = termOf(roadmap, 1, "2");

  // 2학기에만 열리는 과목을 1학기에: 확인은 막힘 표시, 저장은 422
  const check = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/plan-check`, { termId: y1t1, courseId: course.V021006 });
  assert.equal(check.status, 200);
  assert.equal(check.body.allowed, false);
  assert.equal(check.body.blockingIssues[0].code, "COURSE_NOT_OFFERED");
  const notOffered = await addCourse(enrolled, roadmap.id, y1t1, "V021006");
  assert.equal(notOffered.status, 422);
  assert.equal(notOffered.body.error.code, "COURSE_NOT_OFFERED");

  // A0 로 이수한 과목은 422, C+ 과목은 재수강 표시 시에만 저장
  assert.equal((await addCourse(enrolled, roadmap.id, y1t2, "CTE0001")).body.error.code, "RETAKE_NOT_ALLOWED");
  const noFlag = await addCourse(enrolled, roadmap.id, y1t2, "V020010");
  assert.equal(noFlag.status, 422);
  assert.equal(noFlag.body.error.details.retakeEligible, true);
  const retake = await addCourse(enrolled, roadmap.id, y1t2, "V020010", true);
  assert.equal(retake.status, 201);
  assert.equal(retake.body.isRetake, true);
  // 같은 과목 재수강 카드는 하나만
  assert.equal((await addCourse(enrolled, roadmap.id, y1t2, "V020010", true)).status, 409);

  // 처음 수강한 카드가 있는 로드맵에도 재수강 카드를 넣을 수 있음(시연 계정 대표 로드맵의 2025-2 알고리즘 C+)
  const mine = (await api(enrolled, "GET", "/me/roadmaps")).body.items.find((r) => r.isRepresentative);
  const detail = (await api(enrolled, "GET", `/roadmaps/${mine.id}`)).body;
  const original = detail.terms.flatMap((t) => t.items).find((i) => i.courseId === String(course.V020010));
  assert.equal(original?.isRetake, false);
  const later = await addCourse(enrolled, mine.id, termOf(detail, 4, "2"), "V020010", true);
  assert.equal(later.status, 201);
  assert.equal((await api(enrolled, "DELETE", `/roadmaps/${mine.id}/items/${later.body.id}`)).status, 204);

  // 처음 듣는 과목은 저장, 같은 로드맵에 다시 넣으면 409
  const first = await addCourse(enrolled, roadmap.id, y1t2, "V020016");
  assert.equal(first.status, 201);
  const again = await addCourse(enrolled, roadmap.id, y1t1, "V020016");
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, "ALREADY_EXISTS");

  // 이미 있는 카드를 옮기는 확인은 자기 자신과 중복으로 보지 않음
  const move = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/plan-check`, { termId: y1t1, itemId: first.body.id });
  assert.equal(move.body.allowed, true);
  assert.ok(move.body.warnings.some((w) => w.code === "OFFERING_UNVERIFIED"));
  assert.equal((await api(enrolled, "PATCH", `/roadmaps/${roadmap.id}/items/${first.body.id}`, { termId: y1t1 })).status, 200);

  // 입력 오류와 남의 로드맵
  assert.equal(
    (await api(enrolled, "POST", `/roadmaps/${roadmap.id}/plan-check`, { termId: y1t1, courseId: course.V020018, itemId: first.body.id })).status,
    400,
  );
  assert.equal(
    (await api(freshman, "POST", `/roadmaps/${roadmap.id}/plan-check`, { termId: y1t1, courseId: course.V020018 })).status,
    404,
  );
});

test("한 학기 18학점을 넘기면 경고만 하고 저장은 됨", async () => {
  const roadmap = await newRoadmap(enrolled);
  const termId = termOf(roadmap, 2, "1");
  for (const code of ["V020016", "V020018", "GEN0762", "V024009", "CTS0018", "R010114"]) {
    assert.equal((await addCourse(enrolled, roadmap.id, termId, code)).status, 201); // 18학점
  }
  const check = await api(enrolled, "POST", `/roadmaps/${roadmap.id}/plan-check`, { termId, courseId: course.R01G012 });
  assert.equal(check.body.allowed, true);
  assert.equal(check.body.plannedCredits, 21);
  assert.ok(check.body.warnings.some((w) => w.code === "CREDIT_LIMIT_EXCEEDED"));
  assert.equal((await addCourse(enrolled, roadmap.id, termId, "R01G012")).status, 201);
});
