// 인기 희망 직무(SHARE-04)와 선배 마일스톤 추천(ROAD-04). 학생·졸업생 대표 로드맵을 집계만 하고 개인 정보는 보내지 않음
// 비공개(PRIVATE) 로드맵은 집계에서 뺌. 가상 데이터가 섞이면 isSample 로 표시
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { withConnection } from "../db.js";
import { notFound, parseOrThrow } from "../errors.js";
import { milestoneSuggestions, popularJobs } from "../insights.js";
import { idField } from "../roadmap-store.js";

export const insightsRouter = Router();

const jobsQuery = z.object({ trackId: idField.optional(), otherTrackId: idField.optional() }).strict()
  .refine((q) => !q.otherTrackId || q.trackId, { message: "otherTrackId 는 trackId 와 함께 보내 주세요.", path: ["otherTrackId"] })
  .refine((q) => !q.otherTrackId || q.otherTrackId !== q.trackId, { message: "서로 다른 두 트랙을 골라 주세요.", path: ["otherTrackId"] });
const milestoneQuery = z.object({ jobId: idField }).strict();

// 집계 대상: 학생·졸업생의 대표 로드맵 중 희망 직무가 있고 비공개가 아닌 것
const TARGET = `a.role IN ('STUDENT', 'ALUMNI') AND r.is_representative AND r.visibility <> 'PRIVATE' AND r.job_id IS NOT NULL`;
// 트랙 조건: 없으면 전체, 하나면 1·2트랙 어느 쪽이든, 둘이면 순서와 관계없이 그 조합
const TRACK_FILTER = `(:trackId IS NULL
  OR (:otherTrackId IS NULL AND :trackId IN (r.primary_track_id, r.secondary_track_id))
  OR (r.primary_track_id = :trackId AND r.secondary_track_id = :otherTrackId)
  OR (r.primary_track_id = :otherTrackId AND r.secondary_track_id = :trackId))`;

const NOTICE = "학생·졸업생 대표 로드맵의 희망 직무 집계(비공개 제외)이며 학교 공식 통계가 아닙니다.";

// GET /api/v1/explore/popular-jobs?trackId=&otherTrackId=: 많이 고른 희망 직무 상위 3개
insightsRouter.get("/explore/popular-jobs", requireAuth, async (req, res) => {
  const q = parseOrThrow(jobsQuery, req.query);
  const binds = { trackId: q.trackId ?? null, otherTrackId: q.otherTrackId ?? null };
  const { rows, total } = await withConnection(async (conn) => ({
    rows: (await conn.execute(
      `SELECT j.id AS "jobId", j.name AS "name", j.category AS "category", COUNT(*) AS "count"
         FROM roadmaps r JOIN accounts a ON a.id = r.owner_id JOIN jobs j ON j.id = r.job_id
        WHERE ${TARGET} AND ${TRACK_FILTER}
        GROUP BY j.id, j.name, j.category`,
      binds,
    )).rows,
    total: (await conn.execute(
      `SELECT COUNT(*) AS "n", COUNT(CASE WHEN a.is_sample THEN 1 END) AS "samples"
         FROM roadmaps r JOIN accounts a ON a.id = r.owner_id
        WHERE ${TARGET} AND ${TRACK_FILTER}`,
      binds,
    )).rows[0],
  }));
  res.json({ ...popularJobs(rows, total.n), isSample: total.samples > 0, notice: NOTICE });
});

// GET /api/v1/explore/milestone-suggestions?jobId=: 같은 희망 직무 졸업생이 많이 넣은 마일스톤 상위 5개
insightsRouter.get("/explore/milestone-suggestions", requireAuth, async (req, res) => {
  const { jobId } = parseOrThrow(milestoneQuery, req.query);
  const result = await withConnection(async (conn) => {
    const job = (await conn.execute(`SELECT id AS "id", name AS "name" FROM jobs WHERE id = :jobId`, { jobId })).rows[0];
    if (!job) throw notFound("희망 직무를 찾을 수 없습니다.");
    const binds = { jobId };
    const alumni = (await conn.execute(
      `SELECT COUNT(*) AS "n", COUNT(CASE WHEN a.is_sample THEN 1 END) AS "samples"
         FROM roadmaps r JOIN accounts a ON a.id = r.owner_id
        WHERE ${TARGET} AND a.role = 'ALUMNI' AND r.job_id = :jobId`,
      binds,
    )).rows[0];
    const rows = (await conn.execute(
      `SELECT m.kind AS "kind", m.title AS "title", m.year_after_graduation AS "year", COUNT(DISTINCT r.id) AS "count"
         FROM milestones m JOIN roadmaps r ON r.id = m.roadmap_id JOIN accounts a ON a.id = r.owner_id
        WHERE ${TARGET} AND a.role = 'ALUMNI' AND r.job_id = :jobId
        GROUP BY m.kind, m.title, m.year_after_graduation`,
      binds,
    )).rows;
    return { job: { id: String(job.id), name: job.name }, ...milestoneSuggestions(rows, alumni.n), isSample: alumni.samples > 0 };
  });
  res.json({ ...result, notice: "같은 희망 직무 졸업생 대표 로드맵(비공개 제외)의 마일스톤 집계이며 참고용입니다." });
});
