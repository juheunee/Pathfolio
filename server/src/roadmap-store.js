// 로드맵 소유권 확인, 입력 ID 검사, 조회 결과를 API 응답 모양으로 바꾸는 함수(로드맵, 학기 칸, 카드, 마일스톤 라우터 공용)
import oracledb from "oracledb";
import { z } from "zod";
import { badRequest, notFound } from "./errors.js";

const ID_PATTERN = /^[1-9]\d{0,9}$/;
const str = (v) => (v == null ? null : String(v));

// 주소의 ID. 숫자 형식이 아니면 없는 자원으로 처리
export function toId(value) {
  if (!ID_PATTERN.test(value)) throw notFound();
  return Number(value);
}

// 요청 본문의 ID. 응답과 같은 문자열 ID("12")와 숫자 모두 허용
export const idField = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(ID_PATTERN, "ID 형식이 아닙니다."))
  .transform(Number);

export const atLeastOne = [(body) => Object.keys(body).length > 0, "바꿀 값을 하나 이상 보내 주세요."];

// INSERT ... RETURNING id INTO :newId 의 출력 자리
export const newIdBind = () => ({ dir: oracledb.BIND_OUT, type: oracledb.NUMBER });

// 본인 로드맵이면 행을 잠그고 수정 시각 갱신. 같은 로드맵의 동시 수정은 순서대로 처리, 남의 로드맵은 존재를 숨기고 404
export async function lockOwnRoadmap(conn, roadmapId, accountId) {
  const r = await conn.execute(
    `UPDATE roadmaps SET updated_at = SYSTIMESTAMP WHERE id = :roadmapId AND owner_id = :accountId`,
    { roadmapId, accountId },
  );
  if (r.rowsAffected === 0) throw notFound("로드맵을 찾을 수 없습니다.");
}

// 본인 로드맵인지 확인만(잠금, 수정 시각 갱신 없음). 조회 전용 검사에 사용, 남의 로드맵은 404
export async function assertOwnRoadmap(conn, roadmapId, accountId) {
  const r = await conn.execute(`SELECT 1 FROM roadmaps WHERE id = :roadmapId AND owner_id = :accountId`, {
    roadmapId,
    accountId,
  });
  if (r.rows.length === 0) throw notFound("로드맵을 찾을 수 없습니다.");
}

// 참조할 대상이 있는지 확인. table 은 코드에 적은 표 이름만 사용
export async function assertExists(conn, table, id, field) {
  const r = await conn.execute(`SELECT 1 FROM ${table} WHERE id = :id`, { id });
  if (r.rows.length === 0) throw badRequest("입력값을 확인해 주세요.", [{ field, message: "없는 항목입니다." }]);
}

// 학기 칸이 같은 로드맵 것인지 확인
export async function assertTerm(conn, roadmapId, termId) {
  const r = await conn.execute(`SELECT 1 FROM roadmap_terms WHERE id = :termId AND roadmap_id = :roadmapId`, {
    termId,
    roadmapId,
  });
  if (r.rows.length === 0) {
    throw badRequest("입력값을 확인해 주세요.", [{ field: "termId", message: "이 로드맵의 학기 칸이 아닙니다." }]);
  }
}

const ROADMAP_SELECT = `
  SELECT r.id AS "id", r.title AS "title", r.is_representative AS "isRepresentative", r.visibility AS "visibility",
         r.show_name AS "showName", r.show_email AS "showEmail", r.copied_from_id AS "copiedFromId",
         r.is_recommended AS "isRecommended", r.recommendation_note AS "recommendationNote",
         r.created_at AS "createdAt", r.updated_at AS "updatedAt",
         p.id AS "primaryId", p.code AS "primaryCode", p.name AS "primaryName",
         s.id AS "secondaryId", s.code AS "secondaryCode", s.name AS "secondaryName",
         j.id AS "jobId", j.name AS "jobName"
    FROM roadmaps r
    JOIN tracks p ON p.id = r.primary_track_id
    JOIN tracks s ON s.id = r.secondary_track_id
    LEFT JOIN jobs j ON j.id = r.job_id
   WHERE r.owner_id = :accountId`;

export const toRoadmapPreview = (r) => ({
  id: String(r.id),
  title: r.title,
  primaryTrack: { id: String(r.primaryId), code: r.primaryCode, name: r.primaryName },
  secondaryTrack: { id: String(r.secondaryId), code: r.secondaryCode, name: r.secondaryName },
  job: r.jobId == null ? null : { id: String(r.jobId), name: r.jobName },
  visibility: r.visibility,
  updatedAt: r.updatedAt,
});

const toSummary = (r) => ({
  ...toRoadmapPreview(r),
  isRepresentative: r.isRepresentative,
  showName: r.showName,
  showEmail: r.showEmail,
  copiedFromId: str(r.copiedFromId),
  isRecommended: r.isRecommended,
  recommendationNote: r.recommendationNote,
  createdAt: r.createdAt,
});

export async function listRoadmaps(conn, accountId) {
  const r = await conn.execute(`${ROADMAP_SELECT} ORDER BY r.id`, { accountId });
  return r.rows.map(toSummary);
}

// 학년 안 학기 칸 순서: 1학기, 여름, 2학기, 겨울, 상상더학기
const TERM_ORDER = `CASE term_code WHEN '1' THEN 1 WHEN 'SUMMER' THEN 2 WHEN '2' THEN 3 WHEN 'WINTER' THEN 4 ELSE 5 END`;

// 로드맵 상세: 요약, 학년별 학기 칸과 칸별 카드, 졸업 후 마일스톤
export async function loadRoadmap(conn, roadmapId, accountId) {
  const r = await conn.execute(`${ROADMAP_SELECT} AND r.id = :roadmapId`, { accountId, roadmapId });
  if (r.rows.length === 0) throw notFound("로드맵을 찾을 수 없습니다.");

  const terms = await conn.execute(
    `SELECT id AS "id", plan_year AS "planYear", term_code AS "termCode"
       FROM roadmap_terms WHERE roadmap_id = :roadmapId ORDER BY plan_year, ${TERM_ORDER}`,
    { roadmapId },
  );
  const items = await loadItems(conn, roadmapId);
  return {
    ...toSummary(r.rows[0]),
    terms: terms.rows.map((t) => ({ ...toTerm(t), items: items.filter((i) => i.termId === String(t.id)) })),
    milestones: await loadMilestones(conn, roadmapId),
  };
}

export const toTerm = (t) => ({ id: String(t.id), planYear: t.planYear, termCode: t.termCode });

// 카드 목록(itemId 를 주면 그 카드만). title 은 교과, 비교과, 학사제도 이름 또는 교외활동 직접 입력 제목
export async function loadItems(conn, roadmapId, itemId) {
  const r = await conn.execute(
    `SELECT i.id AS "id", i.term_id AS "termId", i.kind AS "kind", i.course_id AS "courseId",
            i.program_id AS "programId", i.academic_program_id AS "academicProgramId",
            i.custom_title AS "customTitle", COALESCE(c.name, ep.name, ap.name, i.custom_title) AS "title",
            c.code AS "courseCode", c.credits AS "credits", i.sort_order AS "sortOrder",
            i.is_completed AS "isCompleted", i.result_note AS "resultNote", i.completed_at AS "completedAt",
            i.is_retake AS "isRetake", i.recognized_track_id AS "recognizedTrackId"
       FROM roadmap_items i
       LEFT JOIN courses c ON c.id = i.course_id
       LEFT JOIN extracurricular_programs ep ON ep.id = i.program_id
       LEFT JOIN academic_programs ap ON ap.id = i.academic_program_id
      WHERE i.roadmap_id = :roadmapId ${itemId ? "AND i.id = :itemId" : ""}
      ORDER BY i.term_id, i.sort_order, i.id`,
    itemId ? { roadmapId, itemId } : { roadmapId },
  );
  return r.rows.map((i) => ({
    ...i,
    id: String(i.id),
    termId: String(i.termId),
    courseId: str(i.courseId),
    programId: str(i.programId),
    academicProgramId: str(i.academicProgramId),
    recognizedTrackId: str(i.recognizedTrackId),
  }));
}

// 마일스톤 목록(milestoneId 를 주면 그 카드만), 졸업 후 연차와 순서대로
export async function loadMilestones(conn, roadmapId, milestoneId) {
  const r = await conn.execute(
    `SELECT id AS "id", year_after_graduation AS "yearAfterGraduation", kind AS "kind", title AS "title",
            memo AS "memo", sort_order AS "sortOrder"
       FROM milestones
      WHERE roadmap_id = :roadmapId ${milestoneId ? "AND id = :milestoneId" : ""}
      ORDER BY year_after_graduation, sort_order, id`,
    milestoneId ? { roadmapId, milestoneId } : { roadmapId },
  );
  return r.rows.map((m) => ({ ...m, id: String(m.id) }));
}
