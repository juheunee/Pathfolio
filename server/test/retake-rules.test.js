// 재수강 시뮬레이션(RESULT-03) 단위 테스트(DB 없이). 근거: 학업이수가이드 2026-2 11쪽
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeGpa, retakeOptions, simulateRetakes, usedRetakeCredits } from "../src/retake.js";

// [과목 번호, 학점, 성적(null 이면 수강 중), 연도, 학기]
const rec = (courseId, credits, gradeLetter, takenYear = 2024, termCode = "1") => ({
  courseId, courseCode: `C${courseId}`, courseName: `과목${courseId}`, courseCredits: credits,
  earnedCredits: gradeLetter == null || gradeLetter === "F" ? 0 : credits,
  gradeLetter, takenYear, termCode, recordCategory: "MAJOR_ELECTIVE", recognizedTrackId: 1,
});

// A+ 3, B0 3, C+ 3, F 3 → (13.5 + 9 + 7.5 + 0) / 12 = 2.5, 취득 9
const base = () => [rec(1, 3, "A+"), rec(2, 3, "B0"), rec(3, 3, "C+"), rec(4, 3, "F", 2024, "2")];

test("평점평균: 11학번 이후는 F 학점도 분모에 넣고, P/NP 는 평점에서 뺌", () => {
  assert.deepEqual(computeGpa(base(), { admissionYear: 2024 }), { gpa: 2.5, gradePoints: 30, gpaCredits: 12, earnedCredits: 9 });
  assert.equal(computeGpa(base(), { admissionYear: 2010 }).gpa, 3.33); // 30 / 9
  assert.equal(computeGpa([...base(), rec(5, 1, "P")], { admissionYear: 2024 }).gpa, 2.5);
});

test("재수강 대상: 최종 성적 C+ 이하만, 재수강 중인 과목은 빼고, F 과목은 12학점 한도에 안 넣음", () => {
  const records = [...base(), rec(6, 3, "D0"), rec(6, 3, null, 2026, "2")]; // 6번은 재수강 중
  const options = retakeOptions(records);
  assert.deepEqual(options.map((o) => [o.code, o.gradeLetter, o.countsTowardLimit]), [["C3", "C+", true], ["C4", "F", false]]);
});

test("재수강하면 최종 성적으로만 인정: 이미 재수강해 B+ 받은 과목은 대상 아님, 평점은 B+ 로 계산", () => {
  const records = [rec(1, 3, "C0"), rec(1, 3, "B+", 2025, "1")];
  assert.equal(retakeOptions(records).length, 0);
  assert.deepEqual(computeGpa(records, { admissionYear: 2024 }), { gpa: 3.5, gradePoints: 10.5, gpaCredits: 3, earnedCredits: 3 });
});

test("가이드 예시: C 과목을 A0 로 재수강하면 취득학점 그대로, F 과목을 B+ 로 재수강하면 취득학점 +3", () => {
  const r = simulateRetakes(base(), [{ courseId: 3, expectedGrade: "A0" }, { courseId: 4, expectedGrade: "B+" }], { admissionYear: 2024, gradeLevel: 4 });
  assert.deepEqual(r.before, { gpa: 2.5, gradePoints: 30, gpaCredits: 12, earnedCredits: 9 });
  assert.deepEqual(r.after, { gpa: 3.75, gradePoints: 45, gpaCredits: 12, earnedCredits: 12 }); // 13.5 + 9 + 12 + 10.5
  assert.equal(r.gpaChange, 1.25);
  assert.deepEqual(r.items.map((i) => [i.code, i.earnedCreditsChange]), [["C3", 0], ["C4", 3]]);
  assert.deepEqual(r.warnings, []); // 4학년은 학기 제한 없음, F 과목은 12학점 한도 밖
  assert.deepEqual(r.retakeLimit, { total: 12, used: 0, selected: 3, remainingAfter: 9 });
});

test("재수강에서 F 를 받으면 그 성적으로 인정돼 취득학점이 줄어듦", () => {
  const r = simulateRetakes(base(), [{ courseId: 3, expectedGrade: "F" }], { admissionYear: 2024 });
  assert.equal(r.after.earnedCredits, 6);
  assert.equal(r.items[0].earnedCreditsChange, -3);
  assert.equal(r.after.gpa, 1.88); // 22.5 / 12
});

test("한도: 재학 중 12학점(F 과목, 계절학기 제외), 4학년이 아니면 한 학기 3학점", () => {
  // 이미 쓴 재수강: 10번 C0 → 재수강(정규) 3학점, 11번 F → 재수강은 제외, 12번 D0 → 여름학기 재수강은 제외
  const used = [
    rec(10, 3, "C0"), rec(10, 3, "B0", 2025, "1"),
    rec(11, 3, "F"), rec(11, 3, "B0", 2025, "1"),
    rec(12, 3, "D0"), rec(12, 3, "B0", 2025, "SUMMER"),
  ];
  assert.equal(usedRetakeCredits(used), 3);

  // 이미 9학점을 쓴 학생이 C+ 과목 2개(6학점)를 고르면 두 경고 모두
  const nine = [20, 21, 22].flatMap((id) => [rec(id, 3, "D+"), rec(id, 3, "B0", 2025, "2")]);
  const r = simulateRetakes([...nine, rec(30, 3, "C+"), rec(31, 3, "C0")],
    [{ courseId: 30, expectedGrade: "A0" }, { courseId: 31, expectedGrade: "B+" }], { admissionYear: 2024, gradeLevel: 3 });
  assert.deepEqual(r.warnings.map((w) => w.code), ["RETAKE_LIMIT_EXCEEDED", "RETAKE_TERM_LIMIT"]);
  assert.deepEqual(r.retakeLimit, { total: 12, used: 9, selected: 6, remainingAfter: -3 });
});

test("재수강 대상이 아닌 과목이 섞이면 그 과목 번호를 돌려줌", () => {
  const r = simulateRetakes(base(), [{ courseId: 1, expectedGrade: "A0" }, { courseId: 99, expectedGrade: "A0" }], { admissionYear: 2024 });
  assert.deepEqual(r.error.courseIds, [1, 99]);
});

test("P/NP 과목: 평점에서는 빼고 취득학점은 원장 값 그대로(P 3학점 취득, NP 0학점), 재수강 시뮬레이션 전후에도 유지", () => {
  const pass = { ...rec(7, 3, "P"), earnedCredits: 3 };
  const nonPass = { ...rec(8, 3, "NP"), earnedCredits: 0 };
  const records = [...base(), pass, nonPass];
  // 평점은 base 와 같고(2.5), 취득학점은 9 + P 3 = 12
  assert.deepEqual(computeGpa(records, { admissionYear: 2024 }), { gpa: 2.5, gradePoints: 30, gpaCredits: 12, earnedCredits: 12 });
  assert.ok(!retakeOptions(records).some((o) => o.code === "C7" || o.code === "C8"));
  const r = simulateRetakes(records, [{ courseId: 3, expectedGrade: "A0" }], { admissionYear: 2024, gradeLevel: 4 });
  assert.equal(r.before.earnedCredits, 12);
  assert.equal(r.after.earnedCredits, 12);
  assert.equal(r.after.gpa, 2.88); // C+ 7.5 → A0 12: (30 - 7.5 + 12) / 12 = 2.875
});
