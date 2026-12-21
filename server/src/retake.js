// 재수강 시뮬레이션(RESULT-03) 계산. DB 없이 이수 원장만으로 계산(단위 테스트 대상)
// 근거: 학업이수가이드 2026-2 11쪽 "9. 재수강"
// - C+ 이하만 재수강 가능, 재수강 최고 성적 A0, 최종 성적(F 포함)만 인정, 취득학점은 늘지 않음(F 과목 재수강은 취득으로 인정)
// - 한 학기 3학점 이내(4학년은 학기 제한 없음), 재학 중 12학점 이내. 계절학기 재수강과 F 과목 재수강은 12학점에 넣지 않음
// - 11학번 이후 평점평균 = 총 평점 계 / 총 신청 학점 수(F 포함), 10학번 이전 = 총 평점 계 / 총 취득 학점 수
import { RETAKE_GRADES, latestRecord } from "./plan-check.js";

// 4.5 만점 등급 점수. 가이드에 점수표가 없어 종합정보시스템 학기 성적표의 평점총계·평균평점과 대조해 확인
export const GRADE_POINTS = { "A+": 4.5, A0: 4.0, "B+": 3.5, B0: 3.0, "C+": 2.5, C0: 2.0, "D+": 1.5, D0: 1.0, F: 0 };
export const MAX_RETAKE_GRADE = "A0";
export const EXPECTED_GRADES = ["A0", "B+", "B0", "C+", "C0", "D+", "D0", "F"];
export const RETAKE_LIMIT = { total: 12, perTerm: 3 };
export const NOTICE = "학교 공식 판정 아님. 예상 성적으로 계산했으며 이수 원장은 바뀌지 않음";
const SEASONAL = new Set(["SUMMER", "WINTER"]);
const TERM_ORDER = { 1: 1, SUMMER: 2, SANGSANG: 3, 2: 4, WINTER: 5 };
const byTerm = (a, b) => a.takenYear - b.takenYear || TERM_ORDER[a.termCode] - TERM_ORDER[b.termCode];
const round2 = (n) => Math.round(n * 100) / 100;

// 과목별 최종 상태: 평점에 쓰는 성적(가장 최근 확정 성적), 재수강 중 여부
function courseStates(records) {
  const byCourse = new Map();
  for (const r of records) (byCourse.get(r.courseId) ?? byCourse.set(r.courseId, []).get(r.courseId)).push(r);
  return [...byCourse.values()].map((recs) => {
    const sorted = [...recs].sort(byTerm);
    const graded = sorted.filter((r) => r.gradeLetter != null);
    const final = latestRecord(graded);
    const last = latestRecord(recs);
    return { recs: sorted, first: sorted[0], final, inProgress: last.gradeLetter == null };
  });
}

// 이미 쓴 재수강 학점(12학점 한도). 두 번째 이후 기록 중 직전 성적이 F 가 아니고 계절학기가 아닌 것. 수강 중인 재수강도 포함
export function usedRetakeCredits(records) {
  let used = 0;
  for (const { recs } of courseStates(records)) {
    for (let i = 1; i < recs.length; i += 1) {
      const prev = latestRecord(recs.slice(0, i).filter((r) => r.gradeLetter != null));
      if (prev?.gradeLetter === "F" || SEASONAL.has(recs[i].termCode)) continue;
      used += recs[i].courseCredits;
    }
  }
  return used;
}

// 평점평균과 취득학점. overrides: { courseId: 예상 성적 } 이면 그 과목의 최종 성적을 바꿔 계산
export function computeGpa(records, { admissionYear, overrides = {} } = {}) {
  const failCounts = admissionYear == null || admissionYear >= 2011;
  let points = 0;
  let attempted = 0;
  let earned = 0;
  for (const { final } of courseStates(records)) {
    if (!final) continue;
    const grade = overrides[final.courseId] ?? final.gradeLetter;
    if (!(grade in GRADE_POINTS)) {
      // P/NP 등은 평점에서 빼되 취득학점은 원장 값 그대로(P 는 취득, NP 는 0)
      earned += final.earnedCredits ?? 0;
      continue;
    }
    const credits = final.courseCredits;
    if (grade !== "F") earned += credits;
    if (grade === "F" && !failCounts) continue;
    points += GRADE_POINTS[grade] * credits;
    attempted += credits;
  }
  return { gpa: attempted ? round2(points / attempted) : null, gradePoints: round2(points), gpaCredits: attempted, earnedCredits: earned };
}

// 재수강할 수 있는 과목: 최종 확정 성적이 C+ 이하이고 지금 재수강 중이 아닌 과목
export function retakeOptions(records) {
  return courseStates(records)
    .filter(({ final, inProgress }) => final && !inProgress && RETAKE_GRADES.has(final.gradeLetter))
    .map(({ first, final, recs }) => ({
      courseId: final.courseId,
      code: final.courseCode,
      name: final.courseName,
      credits: final.courseCredits,
      gradeLetter: final.gradeLetter,
      takenYear: final.takenYear,
      termCode: final.termCode,
      recordCategory: first.recordCategory,
      recognizedTrackId: first.recognizedTrackId ?? null,
      retakeCount: recs.length - 1,
      // F 과목 재수강은 12학점 한도에 넣지 않음
      countsTowardLimit: final.gradeLetter !== "F",
    }));
}

/**
 * 예상 성적으로 다시 계산
 * @param retakes [{ courseId, expectedGrade }]
 * @returns 과목이 재수강 대상이 아니면 { error: { courseIds } }
 */
export function simulateRetakes(records, retakes, { admissionYear, gradeLevel } = {}) {
  const options = new Map(retakeOptions(records).map((o) => [o.courseId, o]));
  const invalid = retakes.filter((r) => !options.has(r.courseId)).map((r) => r.courseId);
  if (invalid.length) return { error: { courseIds: invalid } };

  const before = computeGpa(records, { admissionYear });
  const overrides = Object.fromEntries(retakes.map((r) => [r.courseId, r.expectedGrade]));
  const after = computeGpa(records, { admissionYear, overrides });

  const items = retakes.map(({ courseId, expectedGrade }) => {
    const o = options.get(courseId);
    const was = o.gradeLetter !== "F";
    const will = expectedGrade !== "F";
    return { ...o, expectedGrade, earnedCreditsChange: (will ? o.credits : 0) - (was ? o.credits : 0) };
  });

  const used = usedRetakeCredits(records);
  const selected = items.filter((i) => i.countsTowardLimit).reduce((s, i) => s + i.credits, 0);
  const warnings = [];
  if (used + selected > RETAKE_LIMIT.total) {
    warnings.push({
      code: "RETAKE_LIMIT_EXCEEDED",
      message: `재학 중 재수강은 ${RETAKE_LIMIT.total}학점까지입니다(F 과목, 계절학기 재수강 제외). 이미 ${used}학점을 썼습니다.`,
      details: { used, selected, limit: RETAKE_LIMIT.total },
    });
  }
  // 한 학기 제한은 F 과목도 포함
  const selectedAll = items.reduce((s, i) => s + i.credits, 0);
  if (gradeLevel !== 4 && selectedAll > RETAKE_LIMIT.perTerm) {
    warnings.push({
      code: "RETAKE_TERM_LIMIT",
      message: `정규학기 재수강은 한 학기 ${RETAKE_LIMIT.perTerm}학점까지라 여러 학기에 나눠 들어야 합니다(4학년은 학기 제한 없음).`,
      details: { selected: selectedAll, perTerm: RETAKE_LIMIT.perTerm },
    });
  }

  return {
    before,
    after,
    gpaChange: before.gpa != null && after.gpa != null ? round2(after.gpa - before.gpa) : null,
    items,
    retakeLimit: { total: RETAKE_LIMIT.total, used, selected, remainingAfter: RETAKE_LIMIT.total - used - selected },
    warnings,
    notice: NOTICE,
  };
}
