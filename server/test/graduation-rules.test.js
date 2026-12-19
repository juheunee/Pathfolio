// 졸업 계산 단위 테스트(DB 없이 실행). 사례 1~3 은 노션 「공식 학사 데이터 및 졸업 요건 조사」의 검증 사례(가상 이수 내역으로 같은 숫자를 재현)
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRequirements, computeGraduation, computePoints, summarizeRecords, termOrdinal } from "../src/graduation.js";

// 시드와 같은 24학번 융합전공Ⅰ 요건 행
const requirements = buildRequirements(
  [
    ["CREDITS", "TOTAL", 130], ["CREDITS", "MAJOR", 78], ["TRACK_CREDITS", "TOTAL", 39],
    ["TRACK_CREDITS", "MAJOR_BASIC", 3], ["TRACK_CREDITS", "MAJOR_REQUIRED", 15], ["TRACK_CREDITS", "MAJOR_ELECTIVE", 21],
    ["CREDITS", "LIBERAL", 31], ["CREDITS", "LIBERAL_REQUIRED", 13], ["CREDITS", "LIBERAL_DISTRIBUTION", 15],
    ["MIN_AREAS", "LIBERAL_DISTRIBUTION", 4], ["CREDITS", "LIBERAL_GENERAL", 3], ["CREDITS", "GENERAL_ELECTIVE", 21],
    ["POINTS", "EXTRACURRICULAR", 800],
  ].map(([requirementType, targetKey, requiredValue]) => ({ requirementType, targetKey, requiredValue })),
);
const MOBILE = 1;
const WEB = 2;
const BA = 3;
const tracksOf = (...ids) => ids.map((id) => ({ id, name: { 1: "모바일", 2: "웹공학", 3: "BA" }[id] }));

// 가상 이수 기록 만들기: [과목 번호, 구분, 인정 트랙, 학점, 성적, 연도, 학기, 영역]
let seq = 0;
const rec = (category, track, credits = 3, grade = "A0", year = 2024, term = "1", area = null, courseId = ++seq) => ({
  courseId, courseCode: `C${courseId}`, courseName: `과목${courseId}`, takenYear: year, termCode: term, gradeLetter: grade,
  earnedCredits: credits, recordCategory: category, recognizedTrackId: track, liberalArea: area,
});
const times = (n, f) => Array.from({ length: n }, f);

// 2026-1 까지 확정 91학점: 모바일 27(전기 3, 전필 6, 전선 18), 웹공학 30(전기 3, 전필 6, 전선 21), 교양 31, 일반선택 3
function case1Records() {
  return [
    rec("MAJOR_BASIC", MOBILE), ...times(2, () => rec("MAJOR_REQUIRED", MOBILE)), ...times(6, () => rec("MAJOR_ELECTIVE", MOBILE)),
    rec("MAJOR_BASIC", WEB), ...times(2, () => rec("MAJOR_REQUIRED", WEB)), ...times(7, () => rec("MAJOR_ELECTIVE", WEB)),
    rec("LIBERAL_REQUIRED", null, 3), rec("LIBERAL_REQUIRED", null, 2), rec("LIBERAL_REQUIRED", null, 2),
    rec("LIBERAL_REQUIRED", null, 3), rec("LIBERAL_REQUIRED", null, 3),
    ...["인문학적 상상력", "사회과학적 상상력", "과학기술 상상력", "예술과 스포츠 상상력", "융합적 상상력"].map((a) =>
      rec("LIBERAL_DISTRIBUTION", null, 3, "B+", 2025, "1", a)),
    rec("LIBERAL_GENERAL", null, 3),
    rec("GENERAL_ELECTIVE", null, 3),
  ];
}
const run = (records, tracks = tracksOf(MOBILE, WEB), plannedCourses = []) =>
  computeGraduation({ requirements, tracks, records, plannedCourses });
const row = (r, key) => r.requirements.find((x) => x.key === key);

test("사례 1: 확정 91/130 → 총 부족 39, 모바일 12, 웹공학 9, 전필 각 9(세부 부족을 총 부족에 더하지 않음)", () => {
  const r = run(case1Records());
  assert.equal(row(r, "TOTAL_CREDITS").actual, 91);
  assert.equal(r.missingCredits.find((m) => m.key === "TOTAL_CREDITS").shortBy, 39);
  assert.equal(row(r, `TRACK_TOTAL:${MOBILE}`).actual, 27);
  assert.equal(r.missingCredits.find((m) => m.key === `TRACK_TOTAL:${MOBILE}`).shortBy, 12);
  assert.equal(r.missingCredits.find((m) => m.key === `TRACK_TOTAL:${WEB}`).shortBy, 9);
  assert.equal(r.missingCredits.find((m) => m.key === `TRACK_MAJOR_REQUIRED:${MOBILE}`).shortBy, 9);
  assert.equal(r.missingCredits.find((m) => m.key === `TRACK_MAJOR_REQUIRED:${WEB}`).shortBy, 9);
  assert.equal(row(r, "LIBERAL_CREDITS").actual, 31);
  assert.equal(row(r, "LIBERAL_AREAS").actual, 5);
  assert.equal(r.eligibleActual, false);
  assert.equal(r.notice, "학교 공식 판정 아님");
});

test("사례 2: 수강 중 15학점은 확정에 넣지 않고 계획에만 → 확정 91 유지, 계획 106, 잔여 24, 전필 9/15", () => {
  const inProgress = [
    rec("MAJOR_REQUIRED", MOBILE, 3, null, 2026, "2"), // 고급모바일프로그래밍
    rec("MAJOR_ELECTIVE", MOBILE, 3, null, 2026, "2"), // 설계패턴
    rec("MAJOR_ELECTIVE", WEB, 3, null, 2026, "2"), // 시스템프로그래밍
    rec("MAJOR_REQUIRED", WEB, 3, null, 2026, "2"), // 웹프레임워크1
    rec("GENERAL_ELECTIVE", null, 3, null, 2026, "2"), // 인체의 구조와 기능
  ];
  const r = run([...case1Records(), ...inProgress]);
  const total = row(r, "TOTAL_CREDITS");
  assert.equal(total.actual, 91);
  assert.equal(total.withPlan, 106);
  assert.equal(r.missingCredits.find((m) => m.key === "TOTAL_CREDITS").shortBy, 24);
  assert.equal(row(r, `TRACK_MAJOR_REQUIRED:${MOBILE}`).withPlan, 9);
  assert.equal(row(r, `TRACK_MAJOR_REQUIRED:${WEB}`).withPlan, 9);
  assert.equal(r.official.filter((c) => c.status === "IN_PROGRESS").length, 5);
});

test("사례 3(가정 A): 2트랙을 웹공학 → BA 로 바꾼 로드맵이면 웹공학 학점은 일반선택, BA 0학점 → BA 부족 39, 총 91 유지", () => {
  const r = run(case1Records(), tracksOf(MOBILE, BA));
  assert.equal(row(r, "TOTAL_CREDITS").actual, 91);
  assert.equal(row(r, `TRACK_TOTAL:${BA}`).actual, 0);
  assert.equal(r.missingCredits.find((m) => m.key === `TRACK_TOTAL:${BA}`).shortBy, 39);
  assert.equal(row(r, `TRACK_TOTAL:${MOBILE}`).actual, 27);
  assert.equal(r.convertedToGeneralElective.reduce((s, c) => s + c.credits, 0), 30);
  assert.equal(r.info.generalElective.actual, 33);
});

test("재수강: 학점은 한 번만, 최근 확정 성적 적용, F 는 0학점, 재수강 중이면 기존 취득 유지", () => {
  const [a] = summarizeRecords([
    rec("MAJOR_ELECTIVE", MOBILE, 3, "C+", 2024, "1", null, 900),
    rec("MAJOR_ELECTIVE", MOBILE, 3, "B+", 2025, "1", null, 900),
  ]);
  assert.deepEqual([a.status, a.gradeLetter, a.earnedCredits, a.retakeCount], ["EARNED", "B+", 3, 1]);
  const [f] = summarizeRecords([rec("MAJOR_ELECTIVE", MOBILE, 3, "F", 2024, "1", null, 901)]);
  assert.deepEqual([f.status, f.earnedCredits], ["FAILED", 0]);
  const [fixed] = summarizeRecords([
    rec("MAJOR_ELECTIVE", MOBILE, 3, "F", 2024, "1", null, 902),
    rec("MAJOR_ELECTIVE", MOBILE, 3, "B0", 2024, "2", null, 902),
  ]);
  assert.equal(fixed.earnedCredits, 3);
  const [retaking] = summarizeRecords([
    rec("MAJOR_ELECTIVE", MOBILE, 3, "C0", 2025, "1", null, 903),
    rec("MAJOR_ELECTIVE", MOBILE, 3, null, 2026, "2", null, 903),
  ]);
  assert.deepEqual([retaking.status, retaking.earnedCredits], ["RETAKING", 3]);

  // 재수강 과목을 로드맵에 넣어도 계획 학점은 늘지 않음
  const r = run(
    [rec("MAJOR_ELECTIVE", MOBILE, 3, "C+", 2024, "1", null, 904)],
    tracksOf(MOBILE, WEB),
    [{ itemId: "1", courseId: 904, code: "C904", name: "과목", credits: 3, isRetake: true, rules: [{ trackId: MOBILE, category: "MAJOR_ELECTIVE" }] }],
  );
  assert.equal(row(r, "TOTAL_CREDITS").withPlan, 3);
});

test("로드맵 계획 과목: 두 트랙 모두 인정이면 더 모자란 트랙에 배정, 어느 트랙에도 없으면 일반선택", () => {
  const records = [rec("MAJOR_REQUIRED", MOBILE, 3), rec("MAJOR_REQUIRED", MOBILE, 3)];
  const both = [{ trackId: MOBILE, category: "MAJOR_REQUIRED" }, { trackId: WEB, category: "MAJOR_REQUIRED" }];
  const r = run(records, tracksOf(MOBILE, WEB), [
    { itemId: "1", courseId: 950, code: "X", name: "공통 전필", credits: 3, isRetake: false, rules: both },
    { itemId: "2", courseId: 951, code: "Y", name: "다른 트랙 과목", credits: 3, isRetake: false, rules: [] },
  ]);
  assert.deepEqual(r.plannedAssignments.map((a) => [a.bucket, a.trackId ?? null, a.assumed ?? false]), [
    ["MAJOR_REQUIRED", WEB, true],
    ["GENERAL_ELECTIVE", null, false],
  ]);
  assert.equal(row(r, `TRACK_MAJOR_REQUIRED:${WEB}`).withPlan, 3);
  assert.equal(row(r, `TRACK_MAJOR_REQUIRED:${WEB}`).actual, 0);
});

test("전필이 모자라면 아직 넣지 않은 그 트랙 전필 과목을 보여 줌", () => {
  const r = computeGraduation({
    requirements, tracks: tracksOf(MOBILE, WEB), records: [], plannedCourses: [],
    requiredCourses: { [MOBILE]: [{ courseId: 7, code: "V021006", name: "고급모바일프로그래밍", credits: 3 }] },
  });
  assert.deepEqual(r.missingCourses.map((c) => [c.trackId, c.code]), [[MOBILE, "V021006"]]);
});

test("비교과: 학기당 200pt, 넘친 몫은 다음 학기까지만 200pt 한도 이월, 8학기차 400pt", () => {
  assert.equal(termOrdinal(2024, 2024, "1"), 1);
  assert.equal(termOrdinal(2024, 2027, "2"), 8);
  const p = computePoints(
    [
      { earnedYear: 2024, termCode: "1", earnedPoints: 250, categoryName: "A" }, // 200 인정, 50 이월
      { earnedYear: 2024, termCode: "2", earnedPoints: 100, categoryName: "B" }, // 100 + 50 = 150
      { earnedYear: 2025, termCode: "1", earnedPoints: 500, categoryName: "A" }, // 200, 200 이월
      // 2025-2 기록 없음: 이월 200 → 200 인정
    ],
    { admissionYear: 2024, currentOrdinal: 5 },
  );
  assert.equal(p.raw, 850);
  assert.equal(p.recognized, 750);
  assert.deepEqual(p.byCategory, { A: 750, B: 100 });
  // 5~8학기: 200 × 3 + 400 = 1000 까지 더 받을 수 있음
  assert.deepEqual(p.guide, { remainingPoints: 50, remainingTerms: 4, maxAchievable: 1000, achievable: true });
  const last = computePoints([{ earnedYear: 2027, termCode: "2", earnedPoints: 500, categoryName: "A" }], { admissionYear: 2024, currentOrdinal: null });
  assert.equal(last.recognized, 400);
  assert.equal(last.guide, null);
});

test("입학년도에 맞는 졸업 요건이 없으면 졸업 가능 여부를 판정하지 않음(빈 요건으로 충족 처리 금지)", () => {
  const records = [
    { courseId: 5, courseCode: "X", courseName: "x", courseCredits: 3, takenYear: 2024, termCode: "1", gradeLetter: "A0", earnedCredits: 3, recordCategory: "MAJOR_ELECTIVE", recognizedTrackId: 1 },
  ];
  const r = computeGraduation({
    requirements: buildRequirements([]),
    tracks: [{ id: 1, name: "A" }, { id: 2, name: "B" }],
    records,
    plannedCourses: [],
    requiredCourses: {},
    points: computePoints([], { admissionYear: 2024, currentOrdinal: 6 }),
  });
  assert.equal(r.eligibleActual, null);
  assert.equal(r.eligibleWithPlan, null);
  assert.deepEqual(r.missingCredits, []);
});

test("입학년도에 맞는 비교과 기준이 없으면 필요 포인트와 달성 안내를 내지 않음", () => {
  const p = computePoints([{ earnedYear: 2024, termCode: "1", earnedPoints: 150, categoryName: "A" }], {
    admissionYear: 2024,
    currentOrdinal: 6,
    required: null,
  });
  assert.equal(p.required, null);
  assert.equal(p.recognized, 150);
  assert.equal(p.guide, null);
});

test("19~23학번 졸업 요건: 교양 28학점과 배분이수 3개 영역만 비교하고 교양필수·배분이수 학점은 비교하지 않음", () => {
  const req = buildRequirements([
    { requirementType: "CREDITS", targetKey: "TOTAL", requiredValue: 130 },
    { requirementType: "CREDITS", targetKey: "LIBERAL", requiredValue: 28 },
    { requirementType: "MIN_AREAS", targetKey: "LIBERAL_DISTRIBUTION", requiredValue: 3 },
  ]);
  const r = computeGraduation({
    requirements: req,
    tracks: [{ id: 1, name: "A" }, { id: 2, name: "B" }],
    records: [],
    plannedCourses: [],
    requiredCourses: {},
    points: null,
  });
  const keys = r.requirements.map((x) => x.key);
  assert.ok(keys.includes("LIBERAL_CREDITS") && keys.includes("LIBERAL_AREAS"));
  assert.ok(!keys.includes("LIBERAL_REQUIRED") && !keys.includes("LIBERAL_DISTRIBUTION"));
  assert.equal(r.requirements.find((x) => x.key === "LIBERAL_CREDITS").required, 28);
  assert.equal(r.eligibleActual, false);
});

