// 유사 이수 학생 과목 추천(RECO-02). /api/v1/me 아래에 연결. 계산 규칙은 similar-courses.js
import { Router } from "express";
import { withConnection } from "../db.js";
import { requireAuth } from "../auth.js";
import { loadTrackRules } from "../graduation-store.js";
import { TOP_PEERS, groupCourses, similarCourses } from "../similar-courses.js";

export const similarCoursesRouter = Router();
similarCoursesRouter.use(requireAuth);

const NOTICE = "이수 과목이 비슷한 학생들의 기록으로 계산한 참고용 추천입니다. 수강 전 개설 여부와 선수과목을 확인하세요.";

// GET /api/v1/me/similar-courses: 이수 과목이 비슷한 학생들이 많이 들었지만 나는 아직 안 들은 과목
similarCoursesRouter.get("/similar-courses", async (req, res) => {
  const result = await withConnection(async (conn) => {
    const [me] = (
      await conn.execute(
        `SELECT department_id AS "departmentId", actual_primary_track_id AS "primaryTrackId",
                actual_secondary_track_id AS "secondaryTrackId"
           FROM accounts WHERE id = :id`,
        { id: req.accountId },
      )
    ).rows;
    const mine = new Set(
      (await conn.execute(`SELECT DISTINCT course_id AS "courseId" FROM academic_records WHERE account_id = :id`, { id: req.accountId })).rows.map(
        (r) => r.courseId,
      ),
    );
    // 비교 대상: 같은 학부의 재학생·졸업생(관리자, 비활성 계정, 본인 제외). 신원은 조회하지 않고 번호는 묶는 용도로만 사용
    // 학생이 늘어도 느려지지 않게 유사도 순위는 DB 가 매기고 상위 학생의 기록만 가져옴. 유사도와 정렬 기준은 similar-courses.js 와 같게 유지
    const rows = (
      await conn.execute(
        `WITH mine AS (SELECT DISTINCT course_id FROM academic_records WHERE account_id = :id),
              peers AS (
                SELECT r.account_id, COUNT(DISTINCT r.course_id) AS total, COUNT(DISTINCT m.course_id) AS common
                  FROM academic_records r
                  JOIN accounts a ON a.id = r.account_id
                  LEFT JOIN mine m ON m.course_id = r.course_id
                 WHERE a.role IN ('STUDENT', 'ALUMNI') AND a.status = 'ACTIVE' AND a.id <> :id
                   AND (:dept IS NULL OR a.department_id = :dept)
                 GROUP BY r.account_id
                HAVING COUNT(DISTINCT m.course_id) > 0
              ),
              top_peers AS (
                SELECT account_id FROM peers
                 ORDER BY common / (total + :mineCount - common) DESC, account_id
                 FETCH FIRST ${TOP_PEERS} ROWS ONLY
              )
         SELECT DISTINCT r.account_id AS "accountId", r.course_id AS "courseId", a.is_sample AS "isSample"
           FROM top_peers p JOIN academic_records r ON r.account_id = p.account_id JOIN accounts a ON a.id = p.account_id`,
        { id: req.accountId, dept: me?.departmentId ?? null, mineCount: mine.size },
      )
    ).rows;
    // 대표 로드맵에 이미 담은 과목은 추천에서 뺌(다시 담으라고 권하지 않도록). 대표가 없으면 빼지 않음
    const planned = new Set(
      (
        await conn.execute(
          `SELECT DISTINCT i.course_id AS "courseId" FROM roadmap_items i JOIN roadmaps m ON m.id = i.roadmap_id
            WHERE m.owner_id = :id AND m.is_representative AND i.kind = 'COURSE'`,
          { id: req.accountId },
        )
      ).rows.map((r) => r.courseId),
    );
    // 교양필수는 학번별로 정해진 과목이라 추천하지 않음(예: 영어 다른 등급을 권하지 않도록)
    const skip = new Set(
      (await conn.execute(`SELECT id AS "id" FROM courses WHERE liberal_category = 'LIBERAL_REQUIRED'`)).rows.map((r) => r.id),
    );
    const calc = similarCourses(mine, groupCourses(rows), planned, skip);

    // 추천 과목 정보와 내 실제 트랙에서 무엇으로 인정되는지(가장 최근 교육과정 기준)
    const courseIds = calc.items.map((i) => i.courseId);
    const trackIds = [me?.primaryTrackId, me?.secondaryTrackId].filter((id) => id != null);
    const courses = courseIds.length
      ? (
          await conn.execute(
            `SELECT id AS "id", code AS "code", name AS "name", credits AS "credits" FROM courses
              WHERE id IN (${courseIds.map((_, i) => ":c" + i).join(", ")})`,
            Object.fromEntries(courseIds.map((id, i) => ["c" + i, id])),
          )
        ).rows
      : [];
    const tracks = trackIds.length
      ? (
          await conn.execute(
            `SELECT id AS "id", name AS "name" FROM tracks WHERE id IN (${trackIds.map((_, i) => ":t" + i).join(", ")})`,
            Object.fromEntries(trackIds.map((id, i) => ["t" + i, id])),
          )
        ).rows
      : [];
    const rules = trackIds.length && courseIds.length ? await loadTrackRules(conn, trackIds, courseIds) : [];

    return {
      reason: calc.reason,
      peerCount: calc.peerCount,
      minPeers: calc.minPeers,
      minMyCourses: calc.minMyCourses,
      myCourseCount: mine.size,
      plannedExcluded: calc.plannedExcluded,
      // 추천에 쓴 비슷한 학생의 기록이 모두 시연용 가상 데이터인지
      isSample: rows.length > 0 && rows.every((r) => r.isSample),
      notice: NOTICE,
      items: calc.items.map((item) => {
        const course = courses.find((c) => c.id === item.courseId);
        return {
          course: { id: String(course.id), code: course.code, name: course.name, credits: course.credits },
          count: item.count,
          ratio: item.ratio,
          recognitions: rules
            .filter((r) => r.courseId === item.courseId)
            .map((r) => ({
              track: { id: String(r.trackId), name: tracks.find((t) => t.id === r.trackId)?.name ?? null },
              category: r.category,
              recommendedYear: r.recommendedYear ?? null,
            })),
        };
      }),
    };
  });
  res.json(result);
});
