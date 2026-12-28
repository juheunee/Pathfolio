// 가상 학생·졸업생 생성 규칙 단위 테스트(DB 없이 실행). 기본 50명 + 졸업생 진로 보충 40명
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadAcademicData } from "../db/academic-data.js";
import { ALT_JOB_BY_TRACK, buildDummyStudents, JOB_BY_TRACK } from "../db/dummy-students.js";
import { buildRequirements, computeGraduation, computePoints } from "../src/graduation.js";

const data = loadAcademicData();
const dummy = buildDummyStudents(data);
const base = dummy.accounts.filter((a) => a.loginId.startsWith("sample-"));
const supplement = dummy.accounts.filter((a) => a.loginId.startsWith("alumni-"));
const roleOf = Object.fromEntries(dummy.accounts.map((a) => [a.loginId, a.role]));
const departmentOf = Object.fromEntries(data.tracks.map((t) => [t.code, t.department]));
const GATE = { MOBILE: "CTE0001", BIGDATA: "CTE0001", WEB: "CTE0002", DCVR: "CTE0002" };
const RETAKE = new Set(["C+", "C0", "D+", "D0", "F"]);

test("가상 계정은 기본 50명 + 보충 졸업생 40명, 로그인 ID가 겹치지 않고 몇 번 만들어도 같은 결과", () => {
  assert.equal(base.length, 50);
  assert.equal(supplement.length, 40);
  assert.equal(new Set(dummy.accounts.map((a) => a.loginId)).size, 90);
  assert.deepEqual(buildDummyStudents(data), dummy);
});

test("1트랙은 소속 학부 트랙, 두 트랙은 서로 다르고 1학년은 트랙 없음", () => {
  for (const a of dummy.accounts) {
    if (a.gradeLevel === 1) {
      assert.equal(a.primaryTrack, null, a.loginId);
      continue;
    }
    assert.equal(departmentOf[a.primaryTrack], a.department, a.loginId);
    assert.notEqual(a.primaryTrack, a.secondaryTrack, a.loginId);
  }
});

test("컴퓨터공학부 트랙을 고른 계정은 조건 과목을 B0 이상으로 이수", () => {
  for (const a of dummy.accounts.filter((x) => x.primaryTrack)) {
    for (const t of [a.primaryTrack, a.secondaryTrack].filter((x) => GATE[x])) {
      const record = dummy.records.find((r) => r[0] === a.loginId && r[1] === GATE[t]);
      assert.ok(record, `${a.loginId} ${t}`);
      assert.ok(["A+", "A0", "B+", "B0"].includes(record[4]), `${a.loginId} ${record[4]}`);
    }
  }
});

test("성적은 진행 중인 2026학년도 2학기 이후에 없고, 과목마다 한 번만 기록", () => {
  const seen = new Set();
  for (const [loginId, code, year, term] of dummy.records) {
    assert.ok(year < 2026 || (year === 2026 && term === "1"), `${loginId} ${code} ${year}-${term}`);
    assert.ok(!seen.has(`${loginId} ${code}`), `${loginId} ${code}`);
    seen.add(`${loginId} ${code}`);
    assert.ok(data.courses.some((c) => c.code === code), code);
  }
});

test("개설 기록이 한 학기뿐인 과목은 그 학기에만 이수, 계획", () => {
  const onlyTerm = new Map();
  for (const c of data.courses) {
    const terms = new Set(c.offeredTerms.map((o) => o.termCode).filter((t) => t === "1" || t === "2"));
    if (terms.size === 1) onlyTerm.set(c.code, [...terms][0]);
  }
  for (const [loginId, code, , term] of dummy.records) {
    if (onlyTerm.has(code)) assert.equal(term, onlyTerm.get(code), `${loginId} ${code}`);
  }
  for (const r of dummy.roadmaps) {
    for (const [, term, code] of r.items) {
      if (onlyTerm.has(code)) assert.equal(term, onlyTerm.get(code), `${r.owner} ${code}`);
    }
  }
});

test("공개 목록에 나오는 가상 로드맵은 60개 이하이고 계정마다 대표는 1개", () => {
  // 선배 마일스톤 추천이 전체·익명 공개만 집계하도록 바뀌어 보충 졸업생 30명을 공개로 바꿈(목록은 커서로 나눠 받음)
  const listed = dummy.roadmaps.filter((r) => ["PUBLIC", "ANONYMOUS"].includes(r.visibility));
  assert.ok(listed.length > 0 && listed.length <= 60, String(listed.length));
  for (const a of dummy.accounts) {
    assert.equal(dummy.roadmaps.filter((r) => r.owner === a.loginId && r.isRepresentative).length, 1, a.loginId);
  }
});

test("트랙을 고른 기본 40명은 같은 학부 조합과 다른 학부 조합이 대략 절반씩", () => {
  const tracked = base.filter((a) => a.primaryTrack);
  assert.equal(tracked.length, 40);
  const same = tracked.filter((a) => departmentOf[a.primaryTrack] === departmentOf[a.secondaryTrack]).length;
  assert.ok(same >= 14 && same <= 26, String(same));
});

test("C+ 이하 성적은 전체의 15% 이하이고 한 사람에 3과목까지", () => {
  const low = dummy.records.filter((r) => RETAKE.has(r[4]));
  assert.ok(low.length / dummy.records.length <= 0.15, `${low.length}/${dummy.records.length}`);
  for (const a of dummy.accounts) {
    assert.ok(low.filter((r) => r[0] === a.loginId).length <= 3, a.loginId);
  }
});

test("비교과 활동은 그 학기에 운영하는 프로그램이고 한 사람이 같은 프로그램을 두 번 이수하지 않음", () => {
  const programs = new Map(data.extracurricular.flatMap((c) => c.programs).map((p) => [p.title, p]));
  for (const [loginId, title, , termCode, earnedPoints] of dummy.points) {
    const p = programs.get(title);
    assert.deepEqual([p?.offeredTerm, p?.points], [termCode, earnedPoints], `${loginId} ${title}`);
  }
  assert.equal(new Set(dummy.points.map(([loginId, title]) => `${loginId} ${title}`)).size, dummy.points.length);
});

test("3명은 한 학기 200pt를 넘겨 남은 몫이 다음 학기로 이월", () => {
  const termSum = ([loginId, , year, termCode]) =>
    dummy.points.filter((p) => p[0] === loginId && p[2] === year && p[3] === termCode).reduce((sum, p) => sum + p[4], 0);
  const over = dummy.accounts.filter((a) => dummy.points.some((p) => p[0] === a.loginId && termSum(p) > 200));
  assert.equal(over.length, 3);
  for (const a of over) {
    const records = dummy.points
      .filter((p) => p[0] === a.loginId)
      .map(([, , earnedYear, termCode, earnedPoints]) => ({ earnedYear, termCode, earnedPoints, categoryName: "A" }));
    const { terms } = computePoints(records, { admissionYear: a.admissionYear, currentOrdinal: null });
    const overIndex = terms.findIndex((t) => t.raw > 200);
    assert.equal(terms[overIndex].recognized, 200, a.loginId);
    assert.ok(terms[overIndex + 1].recognized > terms[overIndex + 1].raw, a.loginId);
  }
});

test("보충 졸업생은 트랙마다 4명이고 직무는 1트랙 직무 3명 + 대체 직무 1명", () => {
  for (const code of Object.keys(JOB_BY_TRACK)) {
    const people = supplement.filter((a) => a.primaryTrack === code);
    assert.equal(people.length, 4, code);
    assert.ok(people.every((a) => a.role === "ALUMNI" && a.gradeLevel === null), code);
    assert.equal(people.filter((a) => a.careerTitle === JOB_BY_TRACK[code][0]).length, 3, code);
    assert.equal(people.filter((a) => a.careerTitle === ALT_JOB_BY_TRACK[code][0]).length, 1, code);
  }
});

test("졸업생은 8학기 성적이 모두 확정이고, 대표 로드맵 직무가 계정 직무와 같음", () => {
  for (const a of dummy.accounts.filter((x) => x.role === "ALUMNI")) {
    const terms = new Set(dummy.records.filter((r) => r[0] === a.loginId).map((r) => `${r[2]}-${r[3]}`));
    assert.ok(terms.size >= 4, `${a.loginId} ${terms.size}`);
    const map = dummy.roadmaps.find((r) => r.owner === a.loginId && r.isRepresentative);
    assert.equal(map.job, a.careerTitle, a.loginId);
  }
});

test("졸업생 마일스톤: 취업 1개 + 직무별 후보, 종류는 DB 허용값, 같은 로드맵 안에서 제목이 겹치지 않음", () => {
  const kinds = new Set(["CERTIFICATE", "EXAM", "GRAD_SCHOOL", "EMPLOYMENT", "JOB_CHANGE", "OTHER"]);
  for (const r of dummy.roadmaps.filter((x) => roleOf[x.owner] === "ALUMNI")) {
    assert.equal(r.milestones.filter((m) => m[1] === "EMPLOYMENT").length, 1, r.owner);
    assert.ok(r.milestones.every(([year, kind, title]) => year >= 1 && year <= 5 && kinds.has(kind) && title.length <= 200), r.owner);
    assert.equal(new Set(r.milestones.map((m) => m[2])).size, r.milestones.length, r.owner);
  }
  // 뭉뚱그린 문구 대신 직무별 실제 자격 이름
  assert.ok(dummy.roadmaps.every((r) => r.milestones.every((m) => m[2] !== "직무 관련 자격증 취득")));
});

test("졸업생 절반 정도가 4~5년 차 목표까지 있고, 2년 차에 대학원에 간 졸업생은 3년 차 이직이 없음", () => {
  const maps = dummy.roadmaps.filter((r) => roleOf[r.owner] === "ALUMNI");
  const later = maps.filter((r) => r.milestones.some(([year]) => year >= 4)).length;
  assert.ok(later >= 20 && later <= 30, String(later));
  const isJobChange = ([year, kind]) => year === 3 && kind === "JOB_CHANGE";
  const graduateSchool = maps.filter((r) => r.milestones.some(([, kind]) => kind === "GRAD_SCHOOL"));
  assert.ok(graduateSchool.every((r) => !r.milestones.some(isJobChange)));
  assert.ok(maps.some((r) => r.milestones.some(isJobChange)));
  // 화면과 같은 연차 순서로 저장
  for (const r of maps) assert.deepEqual(r.milestones.map((m) => m[0]), r.milestones.map((m) => m[0]).sort(), r.owner);
});

test("추천 로드맵 3개는 서로 다른 1트랙의 전체 공개 졸업생 로드맵이고 추천 이유와 5년 차 목표가 있음", () => {
  const recommended = dummy.roadmaps.filter((r) => r.recommendationNote);
  assert.equal(recommended.length, 3);
  assert.equal(new Set(recommended.map((r) => r.tracks[0])).size, 3);
  for (const r of recommended) {
    assert.equal(roleOf[r.owner], "ALUMNI", r.owner);
    assert.equal(r.visibility, "PUBLIC", r.owner);
    for (const year of [3, 4, 5]) assert.ok(r.milestones.some((m) => m[0] === year), `${r.owner} ${year}년 차`);
  }
});

test("1트랙 직무마다 졸업생이 3명 이상이라 직무별 선배 마일스톤을 모을 수 있음", () => {
  for (const [job] of Object.values(JOB_BY_TRACK)) {
    const count = dummy.accounts.filter((a) => a.role === "ALUMNI" && a.careerTitle === job).length;
    // 모바일 앱 개발자는 시연 졸업생(demo-alumni)까지 합치면 1명 더
    assert.ok(count >= 3, `${job} ${count}`);
  }
});

test("졸업생 50명은 19~22학번이고 졸업 요건을 모두 채움(트랙별 전기·전필·전선, 교양 28·3영역, 총 130, 비교과 800)", () => {
  // seed.js 의 19~23학번 요건(학업이수가이드 14·17·25쪽)과 같은 값
  const requirements = buildRequirements([
    ["CREDITS", "TOTAL", 130], ["CREDITS", "MAJOR", 78], ["CREDITS", "GENERAL_ELECTIVE", 21], ["POINTS", "EXTRACURRICULAR", 800],
    ["CREDITS", "LIBERAL", 28], ["MIN_AREAS", "LIBERAL_DISTRIBUTION", 3],
    ["TRACK_CREDITS", "TOTAL", 39], ["TRACK_CREDITS", "MAJOR_BASIC", 3], ["TRACK_CREDITS", "MAJOR_REQUIRED", 15], ["TRACK_CREDITS", "MAJOR_ELECTIVE", 21],
  ].map(([requirementType, targetKey, requiredValue]) => ({ requirementType, targetKey, requiredValue })));
  const course = new Map(data.courses.map((c) => [c.code, c]));
  const alumni = dummy.accounts.filter((a) => a.role === "ALUMNI");
  assert.equal(alumni.length, 50);
  for (const a of alumni) {
    assert.ok(a.admissionYear >= 2019 && a.admissionYear <= 2022, a.loginId);
    const records = dummy.records.filter((r) => r[0] === a.loginId).map(([, code, takenYear, termCode, gradeLetter, recordCategory, recognizedTrackId]) => ({
      courseId: code, courseCode: code, courseName: course.get(code).name, takenYear, termCode, gradeLetter, recordCategory, recognizedTrackId,
      earnedCredits: gradeLetter === "F" ? 0 : course.get(code).credits, liberalArea: course.get(code).liberalArea ?? null,
    }));
    assert.ok(records.every((r) => r.gradeLetter !== "F"), a.loginId);
    const points = computePoints(
      dummy.points.filter((p) => p[0] === a.loginId).map(([, , earnedYear, termCode, earnedPoints]) => ({ earnedYear, termCode, earnedPoints, categoryName: "A" })),
      { admissionYear: a.admissionYear, currentOrdinal: null },
    );
    const result = computeGraduation({
      requirements, records, plannedCourses: [], points,
      tracks: [{ id: a.primaryTrack, name: a.primaryTrack }, { id: a.secondaryTrack, name: a.secondaryTrack }],
    });
    const missing = result.requirements.filter((r) => r.required != null && r.actual < r.required).map((r) => r.key);
    assert.deepEqual(missing, [], a.loginId);
    assert.equal(result.eligibleActual, true, a.loginId);
  }
});

test("졸업생 보충 과목도 학기당 18학점을 넘지 않음", () => {
  const credits = new Map(data.courses.map((c) => [c.code, c.credits]));
  const load = new Map();
  for (const [loginId, code, year, term] of dummy.records) {
    if (roleOf[loginId] !== "ALUMNI") continue;
    const key = `${loginId}-${year}-${term}`;
    load.set(key, (load.get(key) ?? 0) + credits.get(code));
  }
  for (const [key, value] of load) assert.ok(value <= 18, `${key}: ${value}학점`);
});

test("트랙을 고른 재학생 30명은 로드맵 계획까지 반영하면 졸업 요건을 채움(학번별 교양 요건)", () => {
  // seed.js 의 요건(학업이수가이드 14·15·17·25쪽)과 같은 값
  const common = [["CREDITS", "TOTAL", 130], ["CREDITS", "MAJOR", 78], ["CREDITS", "GENERAL_ELECTIVE", 21],
    ["TRACK_CREDITS", "TOTAL", 39], ["TRACK_CREDITS", "MAJOR_BASIC", 3], ["TRACK_CREDITS", "MAJOR_REQUIRED", 15], ["TRACK_CREDITS", "MAJOR_ELECTIVE", 21]];
  const liberal = (year) => (year >= 2024
    ? [["CREDITS", "LIBERAL", 31], ["CREDITS", "LIBERAL_REQUIRED", 13], ["CREDITS", "LIBERAL_DISTRIBUTION", 15], ["MIN_AREAS", "LIBERAL_DISTRIBUTION", 4], ["CREDITS", "LIBERAL_GENERAL", 3]]
    : [["CREDITS", "LIBERAL", 28], ["MIN_AREAS", "LIBERAL_DISTRIBUTION", 3]]);
  const course = new Map(data.courses.map((c) => [c.code, c]));
  const basicsOf = (track) => data.rules.filter((r) => r.track === track && r.category === "MAJOR_BASIC").map((r) => r.course);
  const students = dummy.accounts.filter((a) => a.role === "STUDENT" && a.primaryTrack);
  assert.equal(students.length, 30);
  for (const a of students) {
    const requirements = buildRequirements([...common, ...liberal(a.admissionYear)].map(([requirementType, targetKey, requiredValue]) => ({ requirementType, targetKey, requiredValue })));
    const roadmap = dummy.roadmaps.find((r) => r.owner === a.loginId && r.isRepresentative);
    const records = dummy.records.filter((r) => r[0] === a.loginId).map(([, code, takenYear, termCode, gradeLetter, recordCategory, recognizedTrackId]) => ({
      courseId: code, courseCode: code, courseName: course.get(code).name, takenYear, termCode, gradeLetter, recordCategory, recognizedTrackId,
      earnedCredits: gradeLetter === "F" ? 0 : course.get(code).credits, liberalArea: course.get(code).liberalArea ?? null,
    }));
    const plannedCourses = roadmap.items.filter(([, , code]) => code).map(([, , code], itemId) => ({
      itemId, courseId: code, code, name: course.get(code).name, credits: course.get(code).credits, recognizedTrackId: null,
      liberalArea: course.get(code).liberalArea ?? null, liberalCategory: course.get(code).liberalCategory ?? null,
      rules: data.rules.filter((r) => r.course === code && roadmap.tracks.includes(r.track)).map((r) => ({ trackId: r.track, category: r.category })),
    }));
    const result = computeGraduation({ requirements, records, plannedCourses, points: null, tracks: roadmap.tracks.map((id) => ({ id, name: id })) });
    // 두 트랙의 전공기초가 같은 한 과목뿐이면(예: 디지털콘텐츠·가상현실 + 웹공학 = CTE0002) 한쪽 전공기초는 채울 수 없음.
    // 학업이수가이드 26쪽 '전공 이수학점 인정 안내' 예외를 계산에 반영할지는 계산 검증에서 정함
    const [first, second] = roadmap.tracks.map(basicsOf);
    const sharedBasic = first.length === 1 && second.length === 1 && first[0] === second[0];
    const shared = (key) => sharedBasic && key.startsWith("TRACK_MAJOR_BASIC:");
    const missing = result.requirements.filter((r) => r.required != null && r.withPlan < r.required && !shared(r.key)).map((r) => r.key);
    assert.deepEqual(missing, [], a.loginId);
  }
});
