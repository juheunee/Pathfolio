// 졸업 계산 단위 테스트(DB 없이 실행). 사례 1~3 은 노션 「공식 학사 데이터 및 졸업 요건 조사」의 검증 사례(가상 이수 내역으로 같은 숫자를 재현)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SHARED_BASIC_EXEMPTION, buildRequirements, compareRecognition, compareTrackChange, computeGraduation, computePoints, movableCourses, summarizeRecords, termOrdinal,
} from "../src/graduation.js";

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
const BIGDATA = 9;
const tracksOf = (...ids) => ids.map((id) => ({ id, name: { 1: "모바일", 2: "웹공학", 3: "BA", 9: "빅데이터" }[id] }));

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

test("로드맵에 넣은 교양 과목은 일반선택이 아니라 교양 구분과 배분이수 영역에 더함", () => {
  const card = (courseId, liberalCategory, credits, liberalArea = null) =>
    ({ itemId: String(courseId), courseId, code: `L${courseId}`, name: `교양${courseId}`, credits, liberalCategory, liberalArea, rules: [] });
  const r = run([], undefined, [
    card(901, "LIBERAL_REQUIRED", 2),
    card(902, "LIBERAL_DISTRIBUTION", 3, "인문학적 상상력"),
    card(903, "LIBERAL_DISTRIBUTION", 3, "인문학적 상상력"),
    card(904, "LIBERAL_DISTRIBUTION", 3, "융합적 상상력"),
    card(905, "LIBERAL_GENERAL", 3),
  ]);
  assert.equal(row(r, "LIBERAL_REQUIRED").withPlan, 2);
  assert.equal(row(r, "LIBERAL_DISTRIBUTION").withPlan, 9);
  assert.equal(row(r, "LIBERAL_AREAS").withPlan, 2);
  assert.equal(row(r, "LIBERAL_CREDITS").withPlan, 14);
  assert.equal(row(r, "LIBERAL_CREDITS").actual, 0);
  assert.equal(r.info.generalElective.withPlan, 0);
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

test("인정 트랙을 고른 계획 과목은 그 트랙에만 더하고, 이 조합에 없는 트랙을 골랐으면 자동 배정", () => {
  const both = [{ trackId: MOBILE, category: "MAJOR_REQUIRED" }, { trackId: WEB, category: "MAJOR_ELECTIVE" }];
  const card = (recognizedTrackId) => [{ itemId: "1", courseId: 950, code: "C950", name: "과목", credits: 3, recognizedTrackId, rules: both }];
  const planned = (trackId, tracks) => {
    const r = run([], tracks, card(trackId));
    return [row(r, `TRACK_TOTAL:${MOBILE}`).withPlan, row(r, `TRACK_MAJOR_ELECTIVE:${WEB}`).withPlan, row(r, "TOTAL_CREDITS").withPlan, r.plannedAssignments[0].assumed];
  };
  assert.deepEqual(planned(MOBILE), [3, 0, 3, false]);
  assert.deepEqual(planned(WEB), [0, 3, 3, false]);
  assert.deepEqual(planned(null), [0, 3, 3, true]); // 전선 21 이 전필 15 보다 더 모자람
  assert.deepEqual(planned(BA), [0, 3, 3, true]);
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
    requiredCourses: { [MOBILE]: [{ courseId: 7, code: "V021006", name: "고급모바일프로그래밍", credits: 3, recommendedYear: 3 }] },
  });
  assert.deepEqual(r.missingCourses.map((c) => [c.trackId, c.code, c.recommendedYear]), [[MOBILE, "V021006", 3]]);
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


// 트랙 변경 시뮬레이션(EXPL-04): 사례 1(모바일 27 + 웹공학 30, 확정 91)에서 2트랙 웹공학 → BA
const change = (records, plannedCourses = [], requiredCourses = {}) =>
  compareTrackChange({ requirements, currentTracks: tracksOf(MOBILE, WEB), newTracks: tracksOf(MOBILE, BA), records, plannedCourses, requiredCourses });

test("트랙 변경: 빠지는 트랙(웹공학) 30학점은 일반선택으로, 총 취득학점 91 은 그대로, 새 트랙 BA 는 39학점 부족", () => {
  const r = change(case1Records());
  assert.equal(r.convertedCredits, 30);
  assert.equal(r.convertedToGeneralElective.length, 10);
  assert.ok(r.convertedToGeneralElective.every((c) => c.fromTrackId === WEB));
  assert.deepEqual(r.totalCredits, { actual: 91, withPlan: 91 });
  assert.deepEqual(r.majorCredits, { required: 78, before: { actual: 57, withPlan: 57 }, after: { actual: 27, withPlan: 27 } });
  assert.deepEqual(r.generalElective.before, { actual: 3, withPlan: 3 });
  assert.deepEqual(r.generalElective.after, { actual: 33, withPlan: 33 });
  const [mobile, ba] = r.newTrackStatus;
  assert.deepEqual([mobile.isNew, mobile.actual, mobile.shortBy], [false, 27, 12]);
  assert.deepEqual([ba.isNew, ba.actual, ba.required, ba.shortBy], [true, 0, 39, 39]);
  assert.deepEqual(ba.byCategory.map((c) => [c.category, c.shortBy]), [["MAJOR_BASIC", 3], ["MAJOR_REQUIRED", 15], ["MAJOR_ELECTIVE", 21]]);
  assert.deepEqual(r.eligibleWithPlan, { before: false, after: false });
  assert.equal(r.notice, "학교 공식 판정 아님");
});

test("트랙 변경: 로드맵 계획 과목은 새 조합 기준으로 인정, 예전 변경으로 이미 일반선택인 과목은 이번 전환량에서 뺌", () => {
  // BA 로만 인정되는 계획 과목 2개, 웹공학으로만 인정되는 계획 과목 1개(새 조합에서는 일반선택)
  const planned = [
    { itemId: "1", courseId: 901, code: "B1", name: "BA1", credits: 3, rules: [{ trackId: BA, category: "MAJOR_BASIC" }] },
    { itemId: "2", courseId: 902, code: "B2", name: "BA2", credits: 3, rules: [{ trackId: BA, category: "MAJOR_REQUIRED" }] },
    { itemId: "3", courseId: 903, code: "W1", name: "웹1", credits: 3, rules: [{ trackId: WEB, category: "MAJOR_ELECTIVE" }] },
  ];
  // 예전에 빅데이터(트랙 9)로 인정된 과목: 지금 조합에도 없어 이미 일반선택
  const old = rec("MAJOR_ELECTIVE", 9);
  const r = change([...case1Records(), old], planned);
  assert.equal(r.convertedCredits, 30);
  assert.ok(!r.convertedToGeneralElective.some((c) => c.code === old.courseCode));
  const ba = r.newTrackStatus[1];
  assert.deepEqual([ba.actual, ba.withPlan, ba.shortBy], [0, 6, 33]);
  assert.deepEqual(r.generalElective.after, { actual: 36, withPlan: 39 });
  assert.equal(r.totalCredits.withPlan, 94 + 9);
});

test("트랙 변경: 새 트랙의 아직 넣지 않은 전필 과목을 보여 주고 IPP 과목은 따로 표시", () => {
  const requiredCourses = {
    [BA]: [
      { courseId: 801, code: "R1", name: "경영데이터분석", credits: 3 },
      { courseId: 802, code: "R2", name: "SW설계 및 테스트(IPP)", credits: 3 },
    ],
  };
  const r = change(case1Records(), [], requiredCourses);
  const ba = r.missingCourses.filter((c) => c.trackId === BA);
  assert.deepEqual(ba.map((c) => [c.code, c.isIppOnly]), [["R1", false], ["R2", true]]);
});

// 인정 트랙 바꿔 보기: 모바일에서는 전필, 웹공학에서는 전선인 과목 등
const ruleOf = (courseId, ...pairs) => pairs.map(([trackId, category]) => ({ courseId, trackId, category }));

test("인정 트랙 바꿔 보기: 두 트랙이 모두 인정하는 취득, 수강 중 전공만 고를 수 있음", () => {
  const taken = (courseId, category, track, grade) => rec(category, track, 3, grade, 2025, "1", null, courseId);
  const records = [
    taken(801, "MAJOR_REQUIRED", MOBILE, "A0"), taken(802, "MAJOR_ELECTIVE", MOBILE, null), taken(803, "MAJOR_ELECTIVE", MOBILE, "F"),
    taken(804, "MAJOR_ELECTIVE", MOBILE, "A0"), taken(805, "MAJOR_ELECTIVE", BA, "A0"), taken(806, "LIBERAL_GENERAL", null, "A0"),
  ];
  const rules = [
    ...ruleOf(801, [MOBILE, "MAJOR_REQUIRED"], [WEB, "MAJOR_ELECTIVE"]),
    ...ruleOf(802, [MOBILE, "MAJOR_ELECTIVE"], [WEB, "MAJOR_ELECTIVE"]),
    ...ruleOf(803, [MOBILE, "MAJOR_ELECTIVE"], [WEB, "MAJOR_ELECTIVE"]), // F
    ...ruleOf(804, [MOBILE, "MAJOR_ELECTIVE"]), // 한 트랙만 인정
    ...ruleOf(805, [BA, "MAJOR_ELECTIVE"], [WEB, "MAJOR_ELECTIVE"]), // 로드맵 조합 밖의 트랙에서 인정
  ];
  const courses = movableCourses({ tracks: tracksOf(MOBILE, WEB), records, rules });
  assert.deepEqual(courses.map((c) => [c.courseId, c.status, c.to.trackId, c.to.category]), [
    [801, "EARNED", WEB, "MAJOR_ELECTIVE"],
    [802, "IN_PROGRESS", WEB, "MAJOR_ELECTIVE"],
  ]);
});

test("인정 트랙 바꿔 보기: 총 학점은 그대로, 트랙별 학점만 옮기고 이수구분은 옮긴 트랙 기준, 원장은 그대로", () => {
  const records = case1Records();
  const course = records.find((r) => r.recordCategory === "MAJOR_REQUIRED" && r.recognizedTrackId === MOBILE);
  const copy = structuredClone(records);
  const input = { requirements, tracks: tracksOf(MOBILE, WEB), records, plannedCourses: [] };
  const [moved] = movableCourses({ ...input, rules: ruleOf(course.courseId, [MOBILE, "MAJOR_REQUIRED"], [WEB, "MAJOR_ELECTIVE"]) });
  const { changes, before, after } = compareRecognition(input, [moved]);
  assert.deepEqual(changes.map((c) => [c.key, c.before.actual, c.after.actual]), [
    [`TRACK_TOTAL:${MOBILE}`, 27, 24], [`TRACK_MAJOR_REQUIRED:${MOBILE}`, 6, 3],
    [`TRACK_TOTAL:${WEB}`, 30, 33], [`TRACK_MAJOR_ELECTIVE:${WEB}`, 21, 24],
  ]);
  assert.deepEqual(records, copy);
  assert.deepEqual([before.eligibleWithPlan, after.eligibleWithPlan], [false, false]);
  // 옮긴 과목이 없으면 기존 계산과 같음
  const same = compareRecognition(input, []);
  assert.deepEqual([same.changes, same.reassigned, same.before], [[], [], same.after]);
});

test("인정 트랙 바꿔 보기: 수강 중 과목은 계획 반영 값만, 재수강 과목은 학점 한 번만 옮김", () => {
  const records = [
    rec("MAJOR_ELECTIVE", MOBILE, 3, null, 2026, "2", null, 811),
    rec("MAJOR_ELECTIVE", MOBILE, 3, "C+", 2025, "1", null, 812), rec("MAJOR_ELECTIVE", MOBILE, 3, "A0", 2026, "1", null, 812),
  ];
  const both = [[MOBILE, "MAJOR_ELECTIVE"], [WEB, "MAJOR_ELECTIVE"]];
  const input = { requirements, tracks: tracksOf(MOBILE, WEB), records, plannedCourses: [] };
  const courses = movableCourses({ ...input, rules: [...ruleOf(811, ...both), ...ruleOf(812, ...both)] });
  const elective = (id) => {
    const c = compareRecognition(input, courses.filter((x) => x.courseId === id)).changes.find((x) => x.key === `TRACK_MAJOR_ELECTIVE:${WEB}`);
    return [c.before, c.after];
  };
  assert.deepEqual(elective(811), [{ actual: 0, withPlan: 0 }, { actual: 0, withPlan: 3 }]);
  assert.deepEqual(elective(812), [{ actual: 0, withPlan: 0 }, { actual: 3, withPlan: 3 }]);
});

test("인정 트랙 바꿔 보기: 트랙을 고르지 않은 계획 과목의 자동 배정이 달라지면 그 과목을 알려 줌", () => {
  const both = [{ trackId: MOBILE, category: "MAJOR_ELECTIVE" }, { trackId: WEB, category: "MAJOR_ELECTIVE" }];
  const card = (recognizedTrackId) => [{ itemId: "7", courseId: 821, code: "C821", name: "계획 과목", credits: 3, recognizedTrackId, rules: both }];
  const input = (chosen) => ({ requirements, tracks: tracksOf(MOBILE, WEB), records: [rec("MAJOR_ELECTIVE", MOBILE, 3, "A0", 2025, "1", null, 820)], plannedCourses: card(chosen) });
  const moved = movableCourses({ ...input(null), rules: ruleOf(820, [MOBILE, "MAJOR_ELECTIVE"], [WEB, "MAJOR_ELECTIVE"]) });
  assert.deepEqual(compareRecognition(input(null), moved).reassigned, [
    { itemId: "7", code: "C821", name: "계획 과목", credits: 3, fromTrackId: WEB, toTrackId: MOBILE },
  ]);
  assert.deepEqual(compareRecognition(input(WEB), moved).reassigned, []);
});

// 전공기초가 같은 과목인 트랙 조합(5-4). 근거: 컴퓨터공학부 공지 「학점 및 졸업 관련 문의 답변 모음」(2026.08.05) 2번
// 모바일소프트웨어와 빅데이터의 전공기초는 둘 다 컴퓨터프로그래밍(과목 500) 하나뿐
const SHARED_BASIC = { [MOBILE]: [500], [BIGDATA]: [500] };
const mobileFull = () => [
  rec("MAJOR_BASIC", MOBILE, 3, "A0", 2024, "1", null, 500),
  ...times(5, () => rec("MAJOR_REQUIRED", MOBILE)), ...times(7, () => rec("MAJOR_ELECTIVE", MOBILE)),
];
const runShared = (records, basicCourses = SHARED_BASIC, tracks = tracksOf(MOBILE, BIGDATA)) =>
  computeGraduation({ requirements, tracks, records, plannedCourses: [], basicCourses });

test("전공기초가 같은 조합: 과목을 받지 못한 트랙은 전공기초 0학점, 다른 전공으로 39학점을 채우면 트랙 요건 충족", () => {
  // 빅데이터: 전공기초 0, 전필 15, 전선 24 = 39
  const r = runShared([...mobileFull(), ...times(5, () => rec("MAJOR_REQUIRED", BIGDATA)), ...times(8, () => rec("MAJOR_ELECTIVE", BIGDATA))]);
  const basic = row(r, `TRACK_MAJOR_BASIC:${BIGDATA}`);
  assert.deepEqual([basic.required, basic.actual, basic.metWithPlan], [0, 0, true]);
  assert.equal(basic.exemption, SHARED_BASIC_EXEMPTION);
  assert.equal(row(r, `TRACK_MAJOR_BASIC:${MOBILE}`).required, 3);
  assert.equal(row(r, `TRACK_TOTAL:${BIGDATA}`).required, 39);
  assert.equal(row(r, `TRACK_MAJOR_REQUIRED:${BIGDATA}`).required, 15);
  assert.equal(row(r, "MAJOR_CREDITS").required, 78);
  assert.deepEqual(r.missingCredits.filter((m) => m.key.endsWith(`:${BIGDATA}`) || m.key.endsWith(`:${MOBILE}`)), []);
});

test("전공기초가 같은 조합: 빅데이터가 36학점(전필 15, 전선 21)이면 전공기초는 통과지만 트랙 합계 3학점 부족", () => {
  const r = runShared([...mobileFull(), ...times(5, () => rec("MAJOR_REQUIRED", BIGDATA)), ...times(7, () => rec("MAJOR_ELECTIVE", BIGDATA))]);
  const bigdata = r.missingCredits.filter((m) => m.key.endsWith(`:${BIGDATA}`));
  assert.deepEqual(bigdata, [{ key: `TRACK_TOTAL:${BIGDATA}`, label: "빅데이터 합계", shortBy: 3 }]);
});

test("전공기초가 같은 조합: 과목을 2트랙에 인정받았으면 1트랙이 예외, 아무도 못 받았으면 2트랙이 예외", () => {
  const onSecond = runShared([rec("MAJOR_BASIC", BIGDATA, 3, "A0", 2024, "1", null, 500)]);
  assert.equal(row(onSecond, `TRACK_MAJOR_BASIC:${MOBILE}`).required, 0);
  assert.equal(row(onSecond, `TRACK_MAJOR_BASIC:${BIGDATA}`).required, 3);
  const none = runShared([]);
  assert.equal(row(none, `TRACK_MAJOR_BASIC:${MOBILE}`).required, 3);
  assert.equal(row(none, `TRACK_MAJOR_BASIC:${BIGDATA}`).required, 0);
});

test("전공기초 과목이 다른 조합(모바일+웹공학)과 과목 정보가 없을 때는 예외 없이 두 트랙 모두 전공기초 3학점", () => {
  const different = runShared(case1Records(), { [MOBILE]: [500], [WEB]: [501] }, tracksOf(MOBILE, WEB));
  assert.equal(row(different, `TRACK_MAJOR_BASIC:${WEB}`).required, 3);
  assert.equal(row(different, `TRACK_MAJOR_BASIC:${MOBILE}`).required, 3);
  assert.ok(!different.requirements.some((x) => x.exemption));
  const unknown = runShared([], {});
  assert.ok(!unknown.requirements.some((x) => x.exemption));
});

test("인정 트랙 바꿔 보기: 전공기초가 같은 조합에서 그 과목을 옮기면 전공기초 부족이 아니라 트랙 합계 변화만 알림", () => {
  const input = { requirements, tracks: tracksOf(MOBILE, BIGDATA), records: mobileFull(), plannedCourses: [], basicCourses: SHARED_BASIC };
  const { changes } = compareRecognition(input, [{ courseId: 500, to: { trackId: BIGDATA, category: "MAJOR_BASIC" } }]);
  assert.deepEqual(changes.map((c) => [c.key, c.before.withPlan, c.after.withPlan]),
    [[`TRACK_TOTAL:${MOBILE}`, 39, 36], [`TRACK_TOTAL:${BIGDATA}`, 0, 3]]);
});

test("트랙 변경: 바꾼 조합의 전공기초가 같은 과목이면 새 트랙 전공기초 필요 학점을 0으로 보여 줌", () => {
  const r = compareTrackChange({
    requirements, currentTracks: tracksOf(MOBILE, WEB), newTracks: tracksOf(MOBILE, BIGDATA),
    records: mobileFull(), plannedCourses: [], basicCourses: SHARED_BASIC,
  });
  const bigdata = r.newTrackStatus.find((t) => t.trackId === BIGDATA);
  assert.deepEqual(bigdata.byCategory.map((c) => [c.category, c.required, c.shortBy]),
    [["MAJOR_BASIC", 0, 0], ["MAJOR_REQUIRED", 15, 15], ["MAJOR_ELECTIVE", 21, 21]]);
  assert.equal(bigdata.byCategory[0].exemption, SHARED_BASIC_EXEMPTION);
  assert.deepEqual([bigdata.required, bigdata.shortBy], [39, 39]);
});
