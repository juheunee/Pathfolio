// 관리자 홈 집계와 파일 내보내기: 학생, 졸업생이 만든 로드맵 수(트랙, 조합, 공개 범위별)와 화면 이용 횟수. 개인을 알아볼 수 있는 칸은 응답에 넣지 않음
import { Router } from "express";
import { z } from "zod";
import { analyticsCsv, analyticsXlsx, usageCsv, usageXlsx } from "../analytics-export.js";
import { query, withConnection } from "../db.js";
import { parseOrThrow, unprocessable } from "../errors.js";
import { idField } from "../roadmap-store.js";
import { loadUsage } from "../usage.js";

export const adminAnalyticsRouter = Router();

// 조건에 맞는 계정이 이보다 적으면 누구의 로드맵인지 드러날 수 있어 숫자를 보내지 않음
const MIN_ACCOUNTS = 5;

const querySchema = z.object({
  departmentId: idField.optional(),
  gradeLevel: z.enum(["1", "2", "3", "4", "ALUMNI"]).optional(),
});
const format = z.enum(["csv", "xlsx"]);
const exportSchema = querySchema.extend({ format });
// 이용 기록에는 학부가 없어 학년과 기간만 고름
const usageSchema = querySchema.pick({ gradeLevel: true }).extend({
  days: z.enum(["7", "30", "90"]).default("30").transform(Number),
});
const usageExportSchema = usageSchema.extend({ format });

const tooFew = () => unprocessable("TOO_FEW_ACCOUNTS", `집계 대상이 ${MIN_ACCOUNTS}명 미만이라 파일을 만들지 않습니다.`);

// 관리자가 작성한 추천용 로드맵은 제외. 졸업생은 학년 값이 없어 역할로 구분
const TARGET = `a.role IN ('STUDENT', 'ALUMNI')
  AND (:departmentId IS NULL OR a.department_id = :departmentId)
  AND (:gradeLevel IS NULL OR CASE WHEN a.role = 'ALUMNI' THEN 'ALUMNI' ELSE TO_CHAR(a.grade_level) END = :gradeLevel)`;

// 화면 조회와 파일이 같은 숫자를 쓰도록 한곳에서 집계
async function loadAnalytics(q) {
  const binds = { departmentId: q.departmentId ?? null, gradeLevel: q.gradeLevel ?? null };
  const { totals, tracks } = await withConnection(async (conn) => ({
    totals: (await conn.execute(
      `SELECT COUNT(DISTINCT a.id) AS "accounts", COUNT(DISTINCT r.owner_id) AS "owners", COUNT(r.id) AS "roadmaps",
              COUNT(CASE WHEN r.is_representative THEN 1 END) AS "representatives",
              COUNT(CASE WHEN p.department_id = s.department_id THEN 1 END) AS "sameDepartment",
              COUNT(CASE WHEN r.visibility = 'PUBLIC' THEN 1 END) AS "PUBLIC",
              COUNT(CASE WHEN r.visibility = 'ANONYMOUS' THEN 1 END) AS "ANONYMOUS",
              COUNT(CASE WHEN r.visibility = 'FRIENDS' THEN 1 END) AS "FRIENDS",
              COUNT(CASE WHEN r.visibility = 'PRIVATE' THEN 1 END) AS "PRIVATE",
              COUNT(CASE WHEN a.is_sample THEN 1 END) AS "samples"
         FROM accounts a
         LEFT JOIN roadmaps r ON r.owner_id = a.id
         LEFT JOIN tracks p ON p.id = r.primary_track_id
         LEFT JOIN tracks s ON s.id = r.secondary_track_id
        WHERE ${TARGET}`,
      binds,
    )).rows[0],
    tracks: (await conn.execute(
      `SELECT t.id AS "id", t.name AS "name", d.name AS "departmentName",
              COUNT(CASE WHEN r.primary_track_id = t.id THEN 1 END) AS "primaryCount",
              COUNT(CASE WHEN r.secondary_track_id = t.id THEN 1 END) AS "secondaryCount"
         FROM tracks t
         JOIN departments d ON d.id = t.department_id
         LEFT JOIN (SELECT r.primary_track_id, r.secondary_track_id
                      FROM roadmaps r JOIN accounts a ON a.id = r.owner_id WHERE ${TARGET}) r
           ON t.id IN (r.primary_track_id, r.secondary_track_id)
        GROUP BY t.id, t.name, d.name
        ORDER BY COUNT(r.primary_track_id) DESC, t.name`,
      binds,
    )).rows,
  }));

  if (totals.accounts < MIN_ACCOUNTS) return { isHidden: true, minAccounts: MIN_ACCOUNTS };
  const { accounts, owners, roadmaps, representatives, sameDepartment, samples, ...visibility } = totals;
  return {
    isHidden: false,
    accountCount: accounts,
    ownerCount: owners,
    roadmapCount: roadmaps,
    representativeCount: representatives,
    tracks: tracks.map((t) => ({ ...t, id: String(t.id) })),
    combinations: { sameDepartment, differentDepartment: roadmaps - sameDepartment },
    visibility,
    isSample: samples > 0,
  };
}

// GET /api/v1/admin/analytics?departmentId=&gradeLevel=: 로드맵 집계. 학부, 학년은 작성자 계정 기준
adminAnalyticsRouter.get("/", async (req, res) => {
  res.json(await loadAnalytics(parseOrThrow(querySchema, req.query)));
});

// GET /api/v1/admin/analytics/export?format=csv|xlsx&departmentId=&gradeLevel=: 같은 조건의 집계를 파일로 내려받기
adminAnalyticsRouter.get("/export", async (req, res) => {
  const { format, ...q } = parseOrThrow(exportSchema, req.query);
  const analytics = await loadAnalytics(q);
  if (analytics.isHidden) throw tooFew();
  const [department] = q.departmentId
    ? await query(`SELECT name AS "name" FROM departments WHERE id = :id`, { id: q.departmentId })
    : [];
  const condition = { departmentName: department?.name, gradeLevel: q.gradeLevel };
  res.type(format).send(await (format === "csv" ? analyticsCsv : analyticsXlsx)(analytics, condition));
});

// 로드맵 집계와 같은 기준으로 대상이 적은 학년은 숫자를 보내지 않음
async function usageFor(q) {
  const [{ accounts }] = await query(
    `SELECT COUNT(*) AS "accounts" FROM accounts a WHERE ${TARGET}`,
    { departmentId: null, gradeLevel: q.gradeLevel ?? null },
  );
  if (accounts < MIN_ACCOUNTS) return { isHidden: true, minAccounts: MIN_ACCOUNTS };
  return { isHidden: false, ...(await loadUsage(q)) };
}

// GET /api/v1/admin/analytics/usage?days=7|30|90&gradeLevel=: 화면별, 날짜별, 시간대별 이용 횟수
adminAnalyticsRouter.get("/usage", async (req, res) => {
  res.json(await usageFor(parseOrThrow(usageSchema, req.query)));
});

// GET /api/v1/admin/analytics/usage/export?format=csv|xlsx&days=&gradeLevel=: 같은 조건의 이용 횟수를 파일로 내려받기
adminAnalyticsRouter.get("/usage/export", async (req, res) => {
  const { format, ...q } = parseOrThrow(usageExportSchema, req.query);
  const usage = await usageFor(q);
  if (usage.isHidden) throw tooFew();
  res.type(format).send(await (format === "csv" ? usageCsv : usageXlsx)(usage, q));
});
