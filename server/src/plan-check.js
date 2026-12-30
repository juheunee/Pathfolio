// 로드맵 교과 카드 배치 검사(ROAD-02). 배치 전 확인(plan-check)과 카드 저장이 같은 규칙을 쓴다
// - 막음: 그 학기에 열리지 않는 과목, 같은 로드맵 안 중복(재수강 카드는 다른 재수강 카드만), 이미 이수했거나 수강 중인 과목(C+ 이하는 재수강 표시 시 허용)
// - 경고: 학기 학점 상한 초과, 그 학기의 개설 기록 없음
// 학점 상한 초과를 막을지는 학교 확인 전이라 경고만 한다(AGENTS.md: 모호한 상한 규칙은 차단 정책을 새로 만들지 않음)
import { badRequest, conflict, unprocessable } from "./errors.js";

// 학기별 계획 학점 상한(학업이수가이드 2026-2: 정규 18, 이월 포함 21 / 계절 6 / 상상더학기 9)
// 상상더학기 학점은 2학기 학점으로 인정되므로 같은 학년의 2학기 + 상상더학기 합도 18(이월 포함 21)을 넘으면 안 됨(가이드 41쪽)
export const CREDIT_LIMITS = {
  1: { limit: 18, carryoverMax: 21 },
  2: { limit: 18, carryoverMax: 21 },
  SUMMER: { limit: 6 },
  WINTER: { limit: 6 },
  SANGSANG: { limit: 9 },
};

// 재수강할 수 있는 성적(C+ 이하, 학업이수가이드 11쪽)
export const RETAKE_GRADES = new Set(["C+", "C0", "D+", "D0", "F"]);

// 한 해 안의 학기 순서(가장 최근 이수 기록을 고를 때 사용)
const TERM_ORDER = { 1: 1, SUMMER: 2, SANGSANG: 3, 2: 4, WINTER: 5 };

// 안내 문구의 학기 이름(한 해 안의 순서대로)
const TERM_NAMES = [["1", "1학기"], ["SUMMER", "여름학기"], ["SANGSANG", "상상더학기"], ["2", "2학기"], ["WINTER", "겨울학기"]];
const termNames = (codes) => TERM_NAMES.filter(([code]) => codes.includes(code)).map(([, name]) => name).join(", ");

// 학점 상한을 함께 계산하는 짝 학기(같은 학년)
export const LINKED_TERM = { 2: "SANGSANG", SANGSANG: "2" };

// 같은 과목의 이수 기록 중 가장 최근 것(재수강했다면 재수강 결과)
export function latestRecord(records) {
  return records.reduce(
    (latest, r) =>
      !latest ||
      r.takenYear > latest.takenYear ||
      (r.takenYear === latest.takenYear && TERM_ORDER[r.termCode] > TERM_ORDER[latest.termCode])
        ? r
        : latest,
    null,
  );
}

const issue = (code, message, details) => ({ code, message, details });

/**
 * 교과 카드 1장을 학기 칸에 놓을 수 있는지 판단(DB 없이 계산하는 부분)
 * @param input.course { id, code, name, credits }
 * @param input.termCode 놓을 학기 칸의 학기 코드
 * @param input.isRetake 재수강으로 표시했는지
 * @param input.offeredTerms 과목 개설 학기 [{ termCode, academicYear, isSample }]. academicYear 가 null 인 행이 해마다 같은 개설 패턴
 * @param input.termCourseCredits 같은 학기 칸에 이미 있는 교과 카드 학점 목록(옮기는 카드 자신은 제외)
 * @param input.linkedTermCredits 같은 학년 짝 학기(2학기 ↔ 상상더학기) 칸의 교과 카드 학점 목록(옮기는 카드 자신은 제외)
 * @param input.duplicateInRoadmap 같은 로드맵의 다른 칸이나 같은 칸에 같은 과목 카드가 이미 있는지
 * @param input.records 이 과목의 본인 이수 기록 [{ takenYear, termCode, gradeLetter }]
 * @param input.isMove 이미 저장된 카드를 다른 칸으로 옮기는지. 옮길 때는 중복, 이수 기록을 다시 보지 않음(넣을 때 이미 확인)
 */
export function evaluatePlacement({
  course,
  termCode,
  isRetake,
  offeredTerms,
  termCourseCredits,
  linkedTermCredits = [],
  duplicateInRoadmap,
  records,
  isMove = false,
}) {
  const blockingIssues = [];
  const warnings = [];

  // 1) 개설 학기: 해마다 같은 개설 패턴이 있을 때만 막음. 연도별 기록은 공식 패턴이 아니라서 그 학기 기록이 없으면 경고만
  const pattern = offeredTerms.filter((o) => o.academicYear == null);
  if (pattern.length === 0) {
    const recordedTermCodes = TERM_NAMES.map(([code]) => code).filter((code) => offeredTerms.some((o) => o.termCode === code));
    if (!recordedTermCodes.includes(termCode)) {
      warnings.push(
        issue(
          "OFFERING_UNVERIFIED",
          recordedTermCodes.length === 0
            ? "이 과목의 개설 학기 자료가 없어 확인이 필요합니다."
            : `이 과목은 ${termNames(recordedTermCodes)} 개설 기록만 있습니다. ${termNames([termCode])}에 열리는지 확인이 필요합니다.`,
          { courseId: String(course.id), recordedTermCodes },
        ),
      );
    }
  } else if (!pattern.some((o) => o.termCode === termCode)) {
    blockingIssues.push(
      issue("COURSE_NOT_OFFERED", "선택한 학기에 개설되지 않는 과목입니다.", {
        courseId: String(course.id),
        termCode,
        offeredTermCodes: pattern.map((o) => o.termCode),
        isSample: pattern.some((o) => o.isSample),
      }),
    );
  }

  // 2) 같은 로드맵 안 중복
  if (!isMove && duplicateInRoadmap) {
    blockingIssues.push(
      issue("DUPLICATE_COURSE", "이 로드맵에 이미 넣은 과목입니다.", { courseId: String(course.id) }),
    );
  }

  // 3) 이미 이수했거나 수강 중인 과목, 재수강 자격
  const last = isMove ? null : latestRecord(records);
  if (isMove) {
    // 넣을 때 확인한 이수 기록은 다시 보지 않음
  } else if (last && last.gradeLetter == null) {
    blockingIssues.push(
      issue("RETAKE_NOT_ALLOWED", "지금 수강 중인 과목입니다.", { courseId: String(course.id), gradeLetter: null }),
    );
  } else if (last && !RETAKE_GRADES.has(last.gradeLetter)) {
    blockingIssues.push(
      issue("RETAKE_NOT_ALLOWED", "이미 이수한 과목입니다. 재수강은 C+ 이하 과목만 할 수 있습니다.", {
        courseId: String(course.id),
        gradeLetter: last.gradeLetter,
      }),
    );
  } else if (last && !isRetake) {
    blockingIssues.push(
      issue("RETAKE_NOT_ALLOWED", "C+ 이하로 이수한 과목입니다. 재수강으로 표시하면 넣을 수 있습니다.", {
        courseId: String(course.id),
        gradeLetter: last.gradeLetter,
        retakeEligible: true,
      }),
    );
  } else if (!last && isRetake) {
    blockingIssues.push(
      issue("RETAKE_NOT_ALLOWED", "이수한 적이 없는 과목은 재수강으로 표시할 수 없습니다.", {
        courseId: String(course.id),
      }),
    );
  }

  // 4) 학기 학점 상한(경고만)
  const plannedCredits = termCourseCredits.reduce((sum, c) => sum + c, 0) + course.credits;
  const creditLimit = CREDIT_LIMITS[termCode];
  if (plannedCredits > creditLimit.limit) {
    const overCarryover = creditLimit.carryoverMax != null && plannedCredits > creditLimit.carryoverMax;
    warnings.push(
      issue(
        "CREDIT_LIMIT_EXCEEDED",
        overCarryover
          ? `이 학기 계획 학점이 이월 포함 최대 ${creditLimit.carryoverMax}학점을 넘습니다.`
          : `이 학기 계획 학점이 ${creditLimit.limit}학점을 넘습니다.` +
              (creditLimit.carryoverMax ? ` 학점 이월이 있으면 최대 ${creditLimit.carryoverMax}학점까지 신청할 수 있습니다.` : ""),
        { plannedCredits, ...creditLimit },
      ),
    );
  }

  // 5) 2학기 + 상상더학기 합산 상한(경고만). 2학기 칸만으로 이미 넘었으면 같은 경고를 겹쳐 내지 않음
  const linkedCredits = linkedTermCredits.reduce((sum, c) => sum + c, 0);
  const combinedCredits = plannedCredits + linkedCredits;
  const secondTerm = CREDIT_LIMITS[2];
  const alreadyWarned = termCode === "2" && plannedCredits > secondTerm.limit;
  if (LINKED_TERM[termCode] && linkedCredits > 0 && combinedCredits > secondTerm.limit && !alreadyWarned) {
    const overCarryover = combinedCredits > secondTerm.carryoverMax;
    warnings.push(
      issue(
        "CREDIT_LIMIT_EXCEEDED",
        overCarryover
          ? `2학기와 상상더학기를 합친 학점이 이월 포함 최대 ${secondTerm.carryoverMax}학점을 넘습니다.`
          : `2학기와 상상더학기를 합친 학점이 ${secondTerm.limit}학점을 넘습니다. 학점 이월이 있으면 최대 ${secondTerm.carryoverMax}학점까지 신청할 수 있습니다.`,
        { scope: "SECOND_TERM_WITH_SANGSANG", combinedCredits, plannedCredits, linkedCredits, ...secondTerm },
      ),
    );
  }

  return { allowed: blockingIssues.length === 0, blockingIssues, warnings, plannedCredits, creditLimit };
}

// 검사에 필요한 값을 DB 에서 읽어 evaluatePlacement 실행. 다른 로드맵의 학기 칸, 없는 과목은 400(카드 API 와 같은 모양)
// excludeItemId 를 주면 그 카드를 옮기는 경우로 보고, 그 카드 학점은 칸 합계에서 빼고 중복, 이수 기록 검사는 건너뜀
export async function checkCoursePlacement(conn, { roadmapId, accountId, termId, courseId, isRetake, excludeItemId }) {
  const [term] = (
    await conn.execute(`SELECT term_code AS "termCode", plan_year AS "planYear" FROM roadmap_terms WHERE id = :termId AND roadmap_id = :roadmapId`, {
      termId,
      roadmapId,
    })
  ).rows;
  if (!term) throw badRequest("입력값을 확인해 주세요.", [{ field: "termId", message: "이 로드맵의 학기 칸이 아닙니다." }]);

  const [course] = (
    await conn.execute(`SELECT id AS "id", code AS "code", name AS "name", credits AS "credits" FROM courses WHERE id = :courseId`, {
      courseId,
    })
  ).rows;
  if (!course) throw badRequest("입력값을 확인해 주세요.", [{ field: "courseId", message: "없는 항목입니다." }]);

  const offeredTerms = (
    await conn.execute(
      `SELECT term_code AS "termCode", academic_year AS "academicYear", is_sample AS "isSample"
         FROM course_offered_terms WHERE course_id = :courseId`,
      { courseId },
    )
  ).rows;

  const exclude = excludeItemId ?? 0;
  const termCourseCredits = (
    await conn.execute(
      `SELECT c.credits AS "credits"
         FROM roadmap_items i JOIN courses c ON c.id = i.course_id
        WHERE i.term_id = :termId AND i.kind = 'COURSE' AND i.id <> :exclude`,
      { termId, exclude },
    )
  ).rows.map((r) => r.credits);

  // 2학기 ↔ 상상더학기 짝 칸(같은 학년)의 교과 학점
  const linkedTermCode = LINKED_TERM[term.termCode];
  const linkedTermCredits = linkedTermCode
    ? (
        await conn.execute(
          `SELECT c.credits AS "credits"
             FROM roadmap_items i
             JOIN roadmap_terms t ON t.id = i.term_id
             JOIN courses c ON c.id = i.course_id
            WHERE t.roadmap_id = :roadmapId AND t.plan_year = :planYear AND t.term_code = :linkedTermCode
              AND i.kind = 'COURSE' AND i.id <> :exclude`,
          { roadmapId, planYear: term.planYear, linkedTermCode, exclude },
        )
      ).rows.map((r) => r.credits)
    : [];

  // 재수강 카드는 처음 수강한 카드와 같은 과목이라 다른 재수강 카드만 중복으로 봄
  const duplicate = (
    await conn.execute(
      `SELECT 1 FROM roadmap_items WHERE roadmap_id = :roadmapId AND course_id = :courseId AND id <> :exclude${isRetake ? " AND is_retake = TRUE" : ""}`,
      { roadmapId, courseId, exclude },
    )
  ).rows.length > 0;

  const records = (
    await conn.execute(
      `SELECT taken_year AS "takenYear", term_code AS "termCode", grade_letter AS "gradeLetter"
         FROM academic_records WHERE account_id = :accountId AND course_id = :courseId`,
      { accountId, courseId },
    )
  ).rows;

  return evaluatePlacement({
    course,
    termCode: term.termCode,
    isRetake,
    offeredTerms,
    termCourseCredits,
    linkedTermCredits,
    duplicateInRoadmap: duplicate,
    records,
    isMove: excludeItemId != null,
  });
}

// 저장 API 용: 막는 문제가 있으면 첫 번째 문제로 오류. 중복은 409, 학사 규칙 위반은 422(API 계약 1절)
export function throwIfBlocked(result) {
  const [first] = result.blockingIssues;
  if (!first) return;
  const details = { ...first.details, blockingIssues: result.blockingIssues, warnings: result.warnings };
  if (first.code === "DUPLICATE_COURSE") throw conflict("ALREADY_EXISTS", first.message, details);
  throw unprocessable(first.code, first.message, details);
}
