// 관리자 홈 집계: 학생, 졸업생이 만든 로드맵 수를 트랙, 조합, 공개 범위별로 셈. 개인을 알아볼 수 있는 칸은 응답에 넣지 않음
import { Router } from "express";
import { z } from "zod";
import { withConnection } from "../db.js";
import { parseOrThrow } from "../errors.js";
import { idField } from "../roadmap-store.js";

export const adminAnalyticsRouter = Router();

// 조건에 맞는 계정이 이보다 적으면 누구의 로드맵인지 드러날 수 있어 숫자를 보내지 않음
const MIN_ACCOUNTS = 5;

const querySchema = z.object({
  departmentId: idField.optional(),
  gradeLevel: z.enum(["1", "2", "3", "4", "ALUMNI"]).optional(),
});

// 관리자가 작성한 추천용 로드맵은 제외. 졸업생은 학년 값이 없어 역할로 구분
const TARGET = `a.role IN ('STUDENT', 'ALUMNI')
  AND (:departmentId IS NULL OR a.department_id = :departmentId)
  AND (:gradeLevel IS NULL OR CASE WHEN a.role = 'ALUMNI' THEN 'ALUMNI' ELSE TO_CHAR(a.grade_level) END = :gradeLevel)`;

// GET /api/v1/admin/analytics?departmentId=&gradeLevel=: 로드맵 집계. 학부, 학년은 작성자 계정 기준
adminAnalyticsRouter.get("/", async (req, res) => {
  const q = parseOrThrow(querySchema, req.query);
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

  if (totals.accounts < MIN_ACCOUNTS) return res.json({ isHidden: true, minAccounts: MIN_ACCOUNTS });
  const { accounts, owners, roadmaps, representatives, sameDepartment, samples, ...visibility } = totals;
  res.json({
    isHidden: false,
    accountCount: accounts,
    ownerCount: owners,
    roadmapCount: roadmaps,
    representativeCount: representatives,
    tracks: tracks.map((t) => ({ ...t, id: String(t.id) })),
    combinations: { sameDepartment, differentDepartment: roadmaps - sameDepartment },
    visibility,
    isSample: samples > 0,
  });
});
