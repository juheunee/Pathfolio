import { Router } from "express";
import { z } from "zod";
import { inTransaction, withConnection } from "../db.js";
import { forbidden, notFound, parseOrThrow, unprocessable } from "../errors.js";
import { loadAccount, loadRecords, loadExtracurricular, pointsFor } from "../graduation-store.js";
import { summarizeRecords, termOrdinal } from "../graduation.js";

export const reflections = Router();
const params = z.object({
  year: z.string().regex(/^[1-9]\d{3}$/).transform(Number),
  termCode: z.enum(["1", "2", "SUMMER", "WINTER", "SANGSANG"]),
});
const text = z.string().trim().min(1).max(500);
const body = z.object({ satisfaction: z.number().int().min(1).max(5), wentWell: text, nextChange: text }).strict();

reflections.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (req.role !== "STUDENT") throw forbidden();
  next();
});

export function groupTerms(records, saved, released) {
  const terms = new Map();
  function ensure(academicYear, termCode) {
    const key = academicYear + "/" + termCode;
    if (!terms.has(key)) terms.set(key, {
      academicYear, termCode, reflection: null, recordResults: [], recognizedPoints: null,
    });
    return terms.get(key);
  }
  for (const { academicYear, termCode, ...reflection } of saved)
    ensure(academicYear, termCode).reflection = reflection;
  for (const row of records) {
    const term = ensure(row.takenYear, row.termCode);
    // 해당 시도의 결과만 사용한다. 이후 재수강 결과는 이전 학기에 적용하지 않는다.
    term.recordResults.push({ recordId: String(row.id), status: summarizeRecords([row])[0].status });
  }
  for (const [key, term] of terms) {
    term.resultsPosted = released.has(key) && term.recordResults.length > 0 &&
      term.recordResults.every(r => r.status === "EARNED" || r.status === "FAILED");
    term.canWrite = term.resultsPosted;
  }
  return [...terms.values()];
}

async function list(conn, accountId) {
  const saved = await conn.execute(
    `SELECT academic_year AS "academicYear", term_code AS "termCode", satisfaction AS "satisfaction",
            went_well AS "wentWell", next_change AS "nextChange", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM semester_reflections WHERE account_id = :accountId`, { accountId });
  const released = new Set((process.env.REFLECTION_RELEASED_TERMS ?? "").split(",").map(s => s.trim()));
  const terms = groupTerms(await loadRecords(conn, accountId), saved.rows, released);
  const account = await loadAccount(conn, accountId);
  if (account.admissionYear) {
    const activities = await loadExtracurricular(conn, accountId);
    const points = pointsFor(account, activities).terms;
    for (const term of terms) {
      const ordinal = termOrdinal(account.admissionYear, term.academicYear, term.termCode);
      // 학기차가 같은 다른 코드의 활동이 있으면 개별 학기 인정량을 추정하지 않는다.
      if (["1", "2"].includes(term.termCode) && !activities.some(a =>
        termOrdinal(account.admissionYear, a.earnedYear, a.termCode) === ordinal && a.termCode !== term.termCode))
        term.recognizedPoints = points.find(p => p.ordinal === ordinal)?.recognized ?? null;
    }
  }
  return terms;
}

reflections.get("/", async (req, res) => {
  res.json({ items: await withConnection(conn => list(conn, req.accountId)) });
});

function findTerm(items, year, code) {
  const term = items.find(t => t.academicYear === year && t.termCode === code);
  if (!term) throw notFound();
  return term;
}

reflections.get("/:year/:termCode", async (req, res) => {
  const { year, termCode } = parseOrThrow(params, req.params);
  res.json(findTerm(await withConnection(conn => list(conn, req.accountId)), year, termCode));
});

reflections.put("/:year/:termCode", async (req, res) => {
  const { year, termCode } = parseOrThrow(params, req.params);
  const input = parseOrThrow(body, req.body ?? {});
  const accountId = req.accountId;
  const result = await inTransaction(async conn => {
    await conn.execute("SELECT id FROM accounts WHERE id = :accountId FOR UPDATE", { accountId });
    const term = findTerm(await list(conn, accountId), year, termCode);
    if (!term.canWrite) throw unprocessable("RESULTS_PENDING", "학기 결과가 아직 확정되지 않았습니다.");
    if (term.reflection && Object.keys(input).every(k => term.reflection[k] === input[k])) return term.reflection;
    await conn.execute(
      `MERGE INTO semester_reflections t USING dual ON
         (t.account_id = :accountId AND t.academic_year = :academicYear AND t.term_code = :termCode)
       WHEN MATCHED THEN UPDATE SET satisfaction = :score, went_well = :good, next_change = :nextChange,
         updated_at = SYSTIMESTAMP
       WHEN NOT MATCHED THEN INSERT (account_id, academic_year, term_code, satisfaction, went_well, next_change)
         VALUES (:accountId, :academicYear, :termCode, :score, :good, :nextChange)`,
      { accountId, academicYear: year, termCode, score: input.satisfaction, good: input.wentWell, nextChange: input.nextChange });
    return findTerm(await list(conn, accountId), year, termCode).reflection;
  });
  res.json(result);
});
