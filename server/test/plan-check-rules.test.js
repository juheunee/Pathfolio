// 로드맵 교과 카드 배치 규칙 단위 테스트(DB 없이 실행). 규칙 근거는 src/plan-check.js 주석 참고
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluatePlacement, latestRecord, throwIfBlocked } from "../src/plan-check.js";

const course = { id: 7, code: "V021006", name: "고급모바일프로그래밍", credits: 3 };
const secondTermOnly = [{ termCode: "2", academicYear: null, isSample: true }];

// 기본값: 2학기에만 열리는 과목을 빈 2학기 칸에 처음 넣음
const place = (overrides = {}) =>
  evaluatePlacement({
    course,
    termCode: "2",
    isRetake: false,
    offeredTerms: secondTermOnly,
    termCourseCredits: [],
    duplicateInRoadmap: false,
    records: [],
    ...overrides,
  });
const codes = (list) => list.map((i) => i.code);

test("열리는 학기에 처음 넣는 과목은 문제 없음", () => {
  const r = place();
  assert.equal(r.allowed, true);
  assert.deepEqual(r.blockingIssues, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.plannedCredits, 3);
});

test("2학기에만 열리는 과목을 1학기에 넣으면 막음(OT 예시)", () => {
  const r = place({ termCode: "1" });
  assert.equal(r.allowed, false);
  assert.deepEqual(codes(r.blockingIssues), ["COURSE_NOT_OFFERED"]);
  assert.deepEqual(r.blockingIssues[0].details.offeredTermCodes, ["2"]);
  assert.equal(r.blockingIssues[0].details.isSample, true);
});

test("연도별 개설 기록에 그 학기가 있으면 경고 없음", () => {
  const r = place({ offeredTerms: [{ termCode: "2", academicYear: 2026, isSample: false }] });
  assert.equal(r.allowed, true);
  assert.deepEqual(r.warnings, []);
});

test("다른 학기의 개설 기록만 있으면 막지 않고 기록이 있는 학기를 경고로 안내", () => {
  const r = place({
    termCode: "1",
    offeredTerms: [
      { termCode: "2", academicYear: 2025, isSample: false },
      { termCode: "2", academicYear: 2026, isSample: false },
      { termCode: "SUMMER", academicYear: 2026, isSample: false },
    ],
  });
  assert.equal(r.allowed, true);
  assert.deepEqual(codes(r.warnings), ["OFFERING_UNVERIFIED"]);
  assert.equal(r.warnings[0].message, "이 과목은 여름학기, 2학기 개설 기록만 있습니다. 1학기에 열리는지 확인이 필요합니다.");
  assert.deepEqual(r.warnings[0].details.recordedTermCodes, ["SUMMER", "2"]);
});

test("개설 자료가 전혀 없으면 막지 않고 확인 필요 경고", () => {
  const r = place({ offeredTerms: [] });
  assert.equal(r.allowed, true);
  assert.deepEqual(codes(r.warnings), ["OFFERING_UNVERIFIED"]);
  assert.match(r.warnings[0].message, /자료가 없어/);
});

test("정규학기 18학점 초과는 경고만(이월 포함 21학점 안내)", () => {
  const r = place({ termCourseCredits: [3, 3, 3, 3, 3] }); // 15 + 3 = 18 → 경고 없음
  assert.deepEqual(r.warnings, []);
  const over = place({ termCourseCredits: [3, 3, 3, 3, 3, 3] }); // 21
  assert.equal(over.allowed, true);
  assert.deepEqual(codes(over.warnings), ["CREDIT_LIMIT_EXCEEDED"]);
  assert.equal(over.warnings[0].details.plannedCredits, 21);
  assert.match(over.warnings[0].message, /최대 21학점까지/);
  const overMax = place({ termCourseCredits: [3, 3, 3, 3, 3, 3, 3] }); // 24
  assert.match(overMax.warnings[0].message, /이월 포함 최대 21학점을 넘습니다/);
});

test("계절학기 6학점, 상상더학기 9학점 초과 경고", () => {
  const offered = [{ termCode: "SUMMER", academicYear: null }, { termCode: "SANGSANG", academicYear: null }];
  const summer = place({ termCode: "SUMMER", offeredTerms: offered, termCourseCredits: [3, 3] }); // 9
  assert.deepEqual(codes(summer.warnings), ["CREDIT_LIMIT_EXCEEDED"]);
  assert.equal(summer.warnings[0].details.limit, 6);
  const sangsang = place({ termCode: "SANGSANG", offeredTerms: offered, termCourseCredits: [3, 3] }); // 9
  assert.deepEqual(sangsang.warnings, []);
});

test("2학기와 상상더학기는 합쳐서 18학점(이월 포함 21) 넘으면 경고", () => {
  const offered = [{ termCode: "2", academicYear: null }, { termCode: "SANGSANG", academicYear: null }];
  // 상상더 6 + 2학기 12 = 18 → 경고 없음
  const ok = place({ termCode: "SANGSANG", offeredTerms: offered, termCourseCredits: [3], linkedTermCredits: [3, 3, 3, 3] });
  assert.deepEqual(ok.warnings, []);
  // 상상더 6 + 2학기 15 = 21 → 합산 경고(각 칸은 상한 안)
  const over = place({ termCode: "SANGSANG", offeredTerms: offered, termCourseCredits: [3], linkedTermCredits: [3, 3, 3, 3, 3] });
  assert.deepEqual(codes(over.warnings), ["CREDIT_LIMIT_EXCEEDED"]);
  assert.equal(over.warnings[0].details.scope, "SECOND_TERM_WITH_SANGSANG");
  assert.equal(over.warnings[0].details.combinedCredits, 21);
  assert.match(over.warnings[0].message, /최대 21학점까지/);
  // 2학기 칸에 넣을 때도 상상더 칸을 같이 봄: 2학기 15 + 상상더 9 = 24
  const fromSecond = place({ termCourseCredits: [3, 3, 3, 3], linkedTermCredits: [3, 3, 3] });
  assert.deepEqual(codes(fromSecond.warnings), ["CREDIT_LIMIT_EXCEEDED"]);
  assert.match(fromSecond.warnings[0].message, /이월 포함 최대 21학점을 넘습니다/);
  // 2학기 칸만으로 이미 넘었으면 합산 경고는 겹치지 않음
  const single = place({ termCourseCredits: [3, 3, 3, 3, 3, 3], linkedTermCredits: [3] });
  assert.equal(single.warnings.length, 1);
  assert.equal(single.warnings[0].details.scope, undefined);
  // 1학기는 상상더학기와 상관없음
  const first = place({ termCode: "1", offeredTerms: [{ termCode: "1", academicYear: null }], termCourseCredits: [3, 3, 3, 3, 3], linkedTermCredits: [9] });
  assert.deepEqual(first.warnings, []);
});

test("같은 로드맵에 이미 있는 과목은 막음", () => {
  assert.deepEqual(codes(place({ duplicateInRoadmap: true }).blockingIssues), ["DUPLICATE_COURSE"]);
});

test("B0 이상으로 이수한 과목은 막음", () => {
  const r = place({ records: [{ takenYear: 2025, termCode: "2", gradeLetter: "B0" }] });
  assert.deepEqual(codes(r.blockingIssues), ["RETAKE_NOT_ALLOWED"]);
  assert.equal(r.blockingIssues[0].details.gradeLetter, "B0");
});

test("C+ 이하 과목은 재수강으로 표시해야 넣을 수 있음", () => {
  const records = [{ takenYear: 2025, termCode: "2", gradeLetter: "C+" }];
  const plain = place({ records });
  assert.deepEqual(codes(plain.blockingIssues), ["RETAKE_NOT_ALLOWED"]);
  assert.equal(plain.blockingIssues[0].details.retakeEligible, true);
  assert.equal(place({ records, isRetake: true }).allowed, true);
  assert.equal(place({ records: [{ takenYear: 2025, termCode: "1", gradeLetter: "F" }], isRetake: true }).allowed, true);
});

test("수강 중인 과목, 이수한 적 없는 과목의 재수강 표시는 막음", () => {
  assert.deepEqual(
    codes(place({ records: [{ takenYear: 2026, termCode: "2", gradeLetter: null }] }).blockingIssues),
    ["RETAKE_NOT_ALLOWED"],
  );
  assert.deepEqual(codes(place({ isRetake: true }).blockingIssues), ["RETAKE_NOT_ALLOWED"]);
});

test("재수강 뒤 성적이 B+ 면 더는 재수강 불가(가장 최근 기록 기준)", () => {
  const records = [
    { takenYear: 2025, termCode: "1", gradeLetter: "C0" },
    { takenYear: 2025, termCode: "2", gradeLetter: "B+" },
  ];
  assert.equal(latestRecord(records).gradeLetter, "B+");
  assert.deepEqual(codes(place({ records, isRetake: true }).blockingIssues), ["RETAKE_NOT_ALLOWED"]);
});

test("같은 해 학기 순서: 1학기 < 여름 < 상상더학기 < 2학기 < 겨울", () => {
  const recs = ["WINTER", "1", "2", "SANGSANG", "SUMMER"].map((termCode) => ({ takenYear: 2025, termCode, gradeLetter: "A0" }));
  assert.equal(latestRecord(recs).termCode, "WINTER");
  assert.equal(latestRecord([]), null);
});

test("이미 넣은 카드를 옮길 때는 중복, 이수 기록을 다시 보지 않고 개설 학기, 학점만 검사", () => {
  const moved = place({
    duplicateInRoadmap: true,
    records: [{ takenYear: 2025, termCode: "2", gradeLetter: "A0" }],
    isMove: true,
  });
  assert.equal(moved.allowed, true);
  assert.deepEqual(codes(place({ termCode: "1", isMove: true }).blockingIssues), ["COURSE_NOT_OFFERED"]);
});

test("저장 API 오류: 중복은 409 ALREADY_EXISTS, 학사 규칙 위반은 422, 문제 없으면 통과", () => {
  assert.throws(() => throwIfBlocked(place({ duplicateInRoadmap: true })), { status: 409, code: "ALREADY_EXISTS" });
  assert.throws(() => throwIfBlocked(place({ termCode: "1" })), (e) => {
    assert.equal(e.status, 422);
    assert.equal(e.code, "COURSE_NOT_OFFERED");
    assert.deepEqual(codes(e.details.blockingIssues), ["COURSE_NOT_OFFERED"]);
    return true;
  });
  assert.doesNotThrow(() => throwIfBlocked(place()));
});
