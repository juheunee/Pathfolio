// 진행률(PROG-01)과 졸업 시뮬레이션(RESULT-01) 계산. DB 없이 계산하는 순수 함수와 DB 에서 입력을 읽는 함수로 나눔
// 근거: 2026-2 학업이수가이드 14쪽(130학점, 800pt), 15쪽(교양 31), 25쪽(트랙별 전기 3·전필 15·전선 21), 11쪽(재수강), 35~36쪽(비교과)
// 학교 공식 졸업 판정이 아니다. 실제 취득(확정 성적)과 계획(수강 중 + 로드맵 계획)을 나눠 계산한다
import { latestRecord } from "./plan-check.js";

export const NOTICE = "학교 공식 판정 아님";
const MAJOR = ["MAJOR_BASIC", "MAJOR_REQUIRED", "MAJOR_ELECTIVE"];
const FAIL_GRADES = new Set(["F", "NP"]);
const TERM_ORDER = { 1: 1, SUMMER: 2, SANGSANG: 3, 2: 4, WINTER: 5 };
export const isIppCourse = (name) => /\(IPP\)\s*$/.test(name ?? "");

// 졸업 요건 행을 계산용 표로. 자유선택 21, 교양 자율선택 3 은 130·31 을 채우고 남는 몫이라 별도 판정하지 않음(INFO)
export function buildRequirements(rows) {
  const get = (type, key) => rows.find((r) => r.requirementType === type && r.targetKey === key)?.requiredValue ?? null;
  return {
    total: get("CREDITS", "TOTAL"),
    major: get("CREDITS", "MAJOR"),
    track: {
      TOTAL: get("TRACK_CREDITS", "TOTAL"),
      MAJOR_BASIC: get("TRACK_CREDITS", "MAJOR_BASIC"),
      MAJOR_REQUIRED: get("TRACK_CREDITS", "MAJOR_REQUIRED"),
      MAJOR_ELECTIVE: get("TRACK_CREDITS", "MAJOR_ELECTIVE"),
    },
    liberal: get("CREDITS", "LIBERAL"),
    liberalRequired: get("CREDITS", "LIBERAL_REQUIRED"),
    liberalDistribution: get("CREDITS", "LIBERAL_DISTRIBUTION"),
    liberalAreas: get("MIN_AREAS", "LIBERAL_DISTRIBUTION"),
    points: get("POINTS", "EXTRACURRICULAR"),
    info: { generalElective: get("CREDITS", "GENERAL_ELECTIVE"), liberalGeneral: get("CREDITS", "LIBERAL_GENERAL") },
  };
}

// 과목별 공식 이수 상태. 재수강은 가장 최근 확정 성적으로 판정하고, 이수구분·인정 트랙은 처음 기록을 따름(가이드 11쪽)
// status: EARNED(확정 취득) / IN_PROGRESS(성적 없음, 처음 듣는 중) / RETAKING(취득했고 재수강 중) / FAILED(F, 재수강 안 함)
export function summarizeRecords(records) {
  const byCourse = new Map();
  for (const r of records) {
    if (!byCourse.has(r.courseId)) byCourse.set(r.courseId, []);
    byCourse.get(r.courseId).push(r);
  }
  const courses = [];
  for (const [courseId, recs] of byCourse) {
    const sorted = [...recs].sort((a, b) => a.takenYear - b.takenYear || TERM_ORDER[a.termCode] - TERM_ORDER[b.termCode]);
    const first = sorted[0];
    const last = latestRecord(recs);
    const lastGraded = latestRecord(recs.filter((r) => r.gradeLetter != null));
    const passed = lastGraded != null && !FAIL_GRADES.has(lastGraded.gradeLetter);
    let status;
    if (last.gradeLetter == null) status = passed ? "RETAKING" : "IN_PROGRESS";
    else status = passed ? "EARNED" : "FAILED";
    courses.push({
      courseId,
      code: first.courseCode,
      name: first.courseName,
      credits: last.earnedCredits,
      category: first.recordCategory,
      recognizedTrackId: first.recognizedTrackId ?? null,
      liberalArea: first.liberalArea ?? null,
      gradeLetter: lastGraded?.gradeLetter ?? null,
      status,
      earnedCredits: passed ? lastGraded.earnedCredits : 0,
      retakeCount: recs.length - 1,
    });
  }
  return courses;
}

// 학점을 담을 칸: 트랙 두 개의 전공 구분, 교양 세 가지, 일반선택
function emptyBuckets(trackIds) {
  const tracks = Object.fromEntries(trackIds.map((id) => [id, Object.fromEntries(MAJOR.map((c) => [c, 0]))]));
  return { tracks, LIBERAL_REQUIRED: 0, LIBERAL_DISTRIBUTION: 0, LIBERAL_GENERAL: 0, GENERAL_ELECTIVE: 0, areas: new Set() };
}

// 공식 기록 한 과목을 칸에 넣음. 로드맵 조합에 없는 트랙으로 인정된 전공 학점은 일반선택으로 바뀜(트랙 변경, 가이드 38쪽)
function addOfficial(b, c, credits, converted) {
  if (MAJOR.includes(c.category)) {
    if (b.tracks[c.recognizedTrackId]) b.tracks[c.recognizedTrackId][c.category] += credits;
    else {
      b.GENERAL_ELECTIVE += credits;
      converted.push({ code: c.code, name: c.name, credits, fromTrackId: c.recognizedTrackId });
    }
  } else if (c.category in b) {
    b[c.category] += credits;
    if (c.category === "LIBERAL_DISTRIBUTION" && c.liberalArea) b.areas.add(c.liberalArea);
  } else b.GENERAL_ELECTIVE += credits;
}

const clone = (b) => ({
  ...b,
  tracks: Object.fromEntries(Object.entries(b.tracks).map(([k, v]) => [k, { ...v }])),
  areas: new Set(b.areas),
});
const trackTotal = (t) => MAJOR.reduce((s, c) => s + t[c], 0);
const sumAll = (b) =>
  Object.values(b.tracks).reduce((s, t) => s + trackTotal(t), 0) +
  b.LIBERAL_REQUIRED + b.LIBERAL_DISTRIBUTION + b.LIBERAL_GENERAL + b.GENERAL_ELECTIVE;

/**
 * 로드맵 한 개 기준 졸업 계산
 * @param input.requirements buildRequirements 결과
 * @param input.tracks [{ id, name }] 로드맵의 1·2트랙(순서대로)
 * @param input.records 본인 교과 이수 원장 [{ courseId, courseCode, courseName, takenYear, termCode, gradeLetter, earnedCredits, recordCategory, recognizedTrackId, liberalArea }]
 * @param input.plannedCourses 로드맵 교과 카드 [{ itemId, courseId, code, name, credits, isRetake, liberalArea, recognizedTrackId, rules: [{ trackId, category }] }] (rules 는 로드맵 두 트랙의 인정 구분만)
 * @param input.requiredCourses 트랙별 전공필수 과목 { trackId: [{ courseId, code, name, credits, recommendedYear }] }
 * @param input.basicCourses 트랙별 전공기초 과목 ID { trackId: [courseId] } (두 트랙의 전공기초가 같은 과목인지 판단용)
 * @param input.points 비교과 인정 결과(computePoints)
 */
export function computeGraduation({ requirements: req, tracks, records, plannedCourses, requiredCourses = {}, basicCourses = {}, points }) {
  const trackIds = tracks.map((t) => t.id);
  const official = summarizeRecords(records);
  const converted = [];

  // 1) 실제 취득: 확정 성적으로 취득한 과목만
  const actual = emptyBuckets(trackIds);
  for (const c of official) if (c.earnedCredits > 0) addOfficial(actual, c, c.earnedCredits, converted);

  // 2) 계획: 실제 + 처음 듣는 중인 과목(통과 가정) + 로드맵 교과 카드 중 아직 취득하지 않은 과목
  const withPlan = clone(actual);
  const counted = new Set(official.filter((c) => c.status === "EARNED" || c.status === "RETAKING").map((c) => c.courseId));
  for (const c of official) {
    if (c.status === "IN_PROGRESS") {
      addOfficial(withPlan, c, c.credits, []);
      counted.add(c.courseId);
    }
  }
  const assignments = [];
  for (const p of plannedCourses) {
    if (counted.has(p.courseId)) continue; // 이미 취득했거나 듣는 중이면 학점이 늘지 않음(재수강 포함)
    counted.add(p.courseId);
    const rules = p.rules.filter((r) => withPlan.tracks[r.trackId]);
    let target;
    // 교양 과목은 트랙 규칙 대신 과목의 교양 구분(liberalCategory)으로 배정
    if (p.liberalCategory) {
      withPlan[p.liberalCategory] += p.credits;
      if (p.liberalArea) withPlan.areas.add(p.liberalArea);
      target = { bucket: p.liberalCategory };
    } else if (rules.length === 0) {
      withPlan.GENERAL_ELECTIVE += p.credits;
      target = { bucket: "GENERAL_ELECTIVE" };
    } else {
      // 두 트랙 모두에 인정되는 과목은 학생이 고른 트랙에 배정. 고르지 않았거나 고른 트랙이 이 조합에 없으면
      // 같은 구분에서 더 모자란 트랙에 배정했다고 가정(동률이면 1트랙)
      const chosen = rules.find((r) => r.trackId === p.recognizedTrackId);
      const need = (r) => (req.track[r.category] ?? 0) - withPlan.tracks[r.trackId][r.category];
      const pick = chosen ?? [...rules].sort((a, b) => need(b) - need(a) || trackIds.indexOf(a.trackId) - trackIds.indexOf(b.trackId))[0];
      withPlan.tracks[pick.trackId][pick.category] += p.credits;
      target = { bucket: pick.category, trackId: pick.trackId, assumed: !chosen && rules.length > 1 };
    }
    assignments.push({ itemId: p.itemId, code: p.code, credits: p.credits, ...target });
  }

  // 3) 요건별 비교
  const rows = [];
  const add = (key, label, required, a, w, extra = {}) => {
    if (required == null) return;
    rows.push({ key, label, required, actual: a, withPlan: w, metActual: a >= required, metWithPlan: w >= required, ...extra });
  };
  add("TOTAL_CREDITS", "졸업 학점", req.total, sumAll(actual), sumAll(withPlan));
  add("MAJOR_CREDITS", "전공 학점", req.major,
    Object.values(actual.tracks).reduce((s, t) => s + trackTotal(t), 0),
    Object.values(withPlan.tracks).reduce((s, t) => s + trackTotal(t), 0));
  const labels = { TOTAL: "합계", MAJOR_BASIC: "전공기초", MAJOR_REQUIRED: "전공필수", MAJOR_ELECTIVE: "전공선택" };
  const exempt = sharedBasicExemption(trackIds, basicCourses, withPlan);
  for (const t of tracks) {
    const a = actual.tracks[t.id];
    const w = withPlan.tracks[t.id];
    add(`TRACK_TOTAL:${t.id}`, `${t.name} 합계`, req.track.TOTAL, trackTotal(a), trackTotal(w), { trackId: t.id });
    for (const cat of MAJOR) {
      const isExempt = cat === "MAJOR_BASIC" && t.id === exempt && req.track[cat] != null;
      add(`TRACK_${cat}:${t.id}`, `${t.name} ${labels[cat]}`, isExempt ? 0 : req.track[cat], a[cat], w[cat],
        { trackId: t.id, ...(isExempt && { exemption: SHARED_BASIC_EXEMPTION }) });
    }
  }
  const liberal = (b) => b.LIBERAL_REQUIRED + b.LIBERAL_DISTRIBUTION + b.LIBERAL_GENERAL;
  add("LIBERAL_CREDITS", "교양 학점", req.liberal, liberal(actual), liberal(withPlan));
  add("LIBERAL_REQUIRED", "교양필수", req.liberalRequired, actual.LIBERAL_REQUIRED, withPlan.LIBERAL_REQUIRED);
  add("LIBERAL_DISTRIBUTION", "선택필수교양", req.liberalDistribution, actual.LIBERAL_DISTRIBUTION, withPlan.LIBERAL_DISTRIBUTION);
  add("LIBERAL_AREAS", "선택필수교양 영역 수", req.liberalAreas, actual.areas.size, withPlan.areas.size);
  if (points) add("EXTRACURRICULAR_POINTS", "비교과 포인트", req.points, points.recognized, points.recognized);

  // 4) 부족분: 계획까지 넣어도 모자란 요건. 세부 부족(트랙 전필 등)을 더해 총 부족 학점을 만들지 않음(중복 집계 방지)
  const missing = rows.filter((r) => !r.metWithPlan).map((r) => ({ key: r.key, label: r.label, shortBy: r.required - r.withPlan }));
  const planned = new Set([...counted]);
  const missingCourses = [];
  for (const t of tracks) {
    const row = rows.find((r) => r.key === `TRACK_MAJOR_REQUIRED:${t.id}`);
    if (!row || row.metWithPlan) continue;
    for (const c of requiredCourses[t.id] ?? []) {
      // IPP 과목(과목명 끝 "(IPP)")은 IPP 일학습병행 참여 학생 지정과목이라 화면에서 따로 표시하도록 구분(가이드 48쪽)
      if (!planned.has(c.courseId)) {
        missingCourses.push({ trackId: t.id, trackName: t.name, ...c, courseId: String(c.courseId), isIppOnly: isIppCourse(c.name) });
      }
    }
  }

  // 졸업 요건 기준이 없으면 판정하지 않음(빈 요건으로 "충족"이 되지 않게)
  const hasBasis = req.total != null;
  return {
    eligibleActual: hasBasis ? rows.every((r) => r.metActual) : null,
    eligibleWithPlan: hasBasis ? rows.every((r) => r.metWithPlan) : null,
    requirements: rows,
    missingCredits: missing,
    missingCourses,
    convertedToGeneralElective: converted,
    plannedAssignments: assignments,
    official,
    info: {
      generalElective: { actual: actual.GENERAL_ELECTIVE, withPlan: withPlan.GENERAL_ELECTIVE, reference: req.info.generalElective },
      liberalGeneral: { actual: actual.LIBERAL_GENERAL, withPlan: withPlan.LIBERAL_GENERAL, reference: req.info.liberalGeneral },
    },
    notice: NOTICE,
  };
}

// 두 트랙의 전공기초가 같은 과목이면(모바일소프트웨어+빅데이터, 웹공학+디지털콘텐츠·가상현실) 그 과목은 한 트랙에만
// 인정되므로 다른 트랙의 전공기초 3학점은 채울 수 없다. 학교 답변에 따라 그 트랙은 전공기초 0학점이 정상이고,
// 트랙 합계 39, 전공필수 15, 전공 78은 그대로라 모자란 3학점은 다른 전공 과목으로 채운다.
// 근거: 컴퓨터공학부 공지 「학점 및 졸업 관련 문의 답변 모음」(2026.08.05) 2번
// 예외를 받는 트랙: 계획 반영 기준 전공기초 학점이 더 적은 트랙(같으면 2트랙). 과목 목록이 다르거나 비어 있으면 예외 없음
export const SHARED_BASIC_EXEMPTION = "두 트랙의 전공기초가 같은 과목이라 이 트랙은 전공기초 0학점으로 봅니다. 트랙 합계와 전공필수 기준은 같습니다.";
export function sharedBasicExemption(trackIds, basicCourses, withPlan) {
  if (trackIds.length !== 2) return null;
  const sets = trackIds.map((id) => [...new Set((basicCourses[id] ?? []).map(String))].sort().join(","));
  if (!sets[0] || sets[0] !== sets[1]) return null;
  const [first, second] = trackIds.map((id) => withPlan.tracks[id].MAJOR_BASIC);
  return first < second ? trackIds[0] : trackIds[1];
}

// 트랙 변경 시뮬레이션(EXPL-04). 지금 실제 1·2트랙과 바꿀 1·2트랙으로 같은 원장(과 로드맵 계획)을 두 번 계산해 비교
// 바꾼 조합에 없는 트랙으로 인정된 기존 전공 학점은 일반선택으로 바뀜(가이드 38쪽). 총 취득학점은 그대로
// plannedCourses[].rules 에는 두 조합의 트랙 규칙이 섞여 있어도 됨(조합마다 걸러 씀). 원장과 실제 트랙은 바꾸지 않음
export const TRACK_CHANGE_TERMS = { from: 3, to: 7 };
export function compareTrackChange({ requirements, currentTracks, newTracks, records, plannedCourses = [], requiredCourses = {}, basicCourses = {} }) {
  const forTracks = (tracks) =>
    plannedCourses.map((p) => ({ ...p, rules: p.rules.filter((r) => tracks.some((t) => t.id === r.trackId)) }));
  const before = computeGraduation({ requirements, tracks: currentTracks, records, plannedCourses: forTracks(currentTracks), requiredCourses, basicCourses });
  const after = computeGraduation({ requirements, tracks: newTracks, records, plannedCourses: forTracks(newTracks), requiredCourses, basicCourses });

  // 이미 예전 트랙 변경으로 일반선택이 된 과목은 이번 변경으로 바뀌는 양에서 뺌
  const alreadyConverted = new Set(before.convertedToGeneralElective.map((c) => c.code));
  const converted = after.convertedToGeneralElective.filter((c) => !alreadyConverted.has(c.code));
  const row = (result, key) => result.requirements.find((r) => r.key === key);
  const pair = (r) => (r ? { actual: r.actual, withPlan: r.withPlan } : null);
  const shortBy = (r) => (r ? Math.max(0, r.required - r.withPlan) : null);

  const labels = { MAJOR_BASIC: "전공기초", MAJOR_REQUIRED: "전공필수", MAJOR_ELECTIVE: "전공선택" };
  const currentIds = new Set(currentTracks.map((t) => t.id));
  const newTrackStatus = newTracks.map((t) => {
    const total = row(after, `TRACK_TOTAL:${t.id}`);
    return {
      trackId: t.id,
      name: t.name,
      isNew: !currentIds.has(t.id),
      required: total?.required ?? null,
      actual: total?.actual ?? null,
      withPlan: total?.withPlan ?? null,
      shortBy: shortBy(total),
      byCategory: Object.entries(labels).map(([category, label]) => {
        const r = row(after, `TRACK_${category}:${t.id}`);
        return { category, label, required: r?.required ?? null, actual: r?.actual ?? null, withPlan: r?.withPlan ?? null, shortBy: shortBy(r),
          ...(r?.exemption && { exemption: r.exemption }) };
      }),
    };
  });

  return {
    convertedToGeneralElective: converted,
    convertedCredits: converted.reduce((s, c) => s + c.credits, 0),
    totalCredits: pair(row(after, "TOTAL_CREDITS")),
    majorCredits: { required: row(after, "MAJOR_CREDITS")?.required ?? null, before: pair(row(before, "MAJOR_CREDITS")), after: pair(row(after, "MAJOR_CREDITS")) },
    generalElective: { reference: after.info.generalElective.reference, before: pick(before.info.generalElective), after: pick(after.info.generalElective) },
    newTrackStatus,
    eligibleWithPlan: { before: before.eligibleWithPlan, after: after.eligibleWithPlan },
    missingCredits: after.missingCredits,
    missingCourses: after.missingCourses,
    notice: NOTICE,
  };
}
const pick = ({ actual, withPlan }) => ({ actual, withPlan });

// 인정 트랙을 바꿔 볼 수 있는 과목: 취득했거나 수강 중인 전공 중 로드맵의 다른 트랙도 인정하는 과목(가이드 40쪽)
// 옮긴 뒤 이수구분은 옮긴 트랙의 인정 규칙을 따른다고 가정(학교의 최종 구분은 신청 결과로 확인)
// rules: [{ trackId, courseId, category }]
export function movableCourses({ tracks, records, rules }) {
  return summarizeRecords(records).flatMap((c) => {
    if (c.status === "FAILED" || !MAJOR.includes(c.category) || !tracks.some((t) => t.id === c.recognizedTrackId)) return [];
    const to = rules.find((r) => r.courseId === c.courseId && r.trackId !== c.recognizedTrackId && tracks.some((t) => t.id === r.trackId));
    if (!to || !MAJOR.includes(to.category)) return [];
    return [{
      courseId: c.courseId, code: c.code, name: c.name, credits: c.credits, status: c.status,
      from: { trackId: c.recognizedTrackId, category: c.category },
      to: { trackId: to.trackId, category: to.category },
    }];
  });
}

// 인정 트랙 바꿔 보기. moved(movableCourses 중 옮길 과목)의 인정 트랙과 이수구분만 바꾼 원장 사본으로 한 번 더 계산해 비교
// 원장은 바꾸지 않음. 인정 트랙을 고르지 않은 계획 과목은 다시 자동 배정되므로 배정이 달라진 과목을 함께 돌려줌
export function compareRecognition(input, moved) {
  const target = new Map(moved.map((c) => [c.courseId, c.to]));
  const records = input.records.map((r) => {
    const to = target.get(r.courseId);
    return to ? { ...r, recognizedTrackId: to.trackId, recordCategory: to.category } : r;
  });
  const before = computeGraduation(input);
  const after = computeGraduation({ ...input, records });
  const verdict = ({ eligibleActual, eligibleWithPlan }) => ({ eligibleActual, eligibleWithPlan });
  return {
    before: verdict(before),
    after: verdict(after),
    changes: before.requirements.flatMap(({ key, label, required, trackId, ...b }, i) => {
      const a = after.requirements[i];
      // 전공기초가 같은 조합에서 그 과목을 옮기면 예외를 받는 트랙만 바뀌고 두 트랙 모두 충족 상태라 제외
      if (a.required !== required) return [];
      if (a.actual === b.actual && a.withPlan === b.withPlan) return [];
      return [{ key, label, required, trackId, before: pick(b), after: pick(a) }];
    }),
    reassigned: after.plannedAssignments.flatMap((a) => {
      const b = before.plannedAssignments.find((x) => x.itemId === a.itemId);
      if (a.trackId === b.trackId) return [];
      const { name } = input.plannedCourses.find((p) => p.itemId === a.itemId);
      return [{ itemId: a.itemId, code: a.code, name, credits: a.credits, fromTrackId: b.trackId, toTrackId: a.trackId }];
    }),
    notice: NOTICE,
  };
}

// 몇 번째 학기인지(1학년 1학기 = 1). 계절·상상더학기는 직전 정규학기로 봄
export function termOrdinal(admissionYear, year, termCode) {
  const base = (year - admissionYear) * 2;
  return termCode === "1" || termCode === "SUMMER" || termCode === "SANGSANG" ? base + 1 : base + 2;
}

/**
 * 비교과 인정 포인트(가이드 35~36쪽): 학기당 200pt 까지 인정, 넘는 몫은 200pt 한도로 다음 학기까지만 이월, 8학기차는 400pt
 * @param records [{ earnedYear, termCode, earnedPoints, categoryName }]
 * @param admissionYear 입학년도(학기 순번 계산), currentOrdinal 지금 몇 번째 학기(남은 학기 계산, 졸업생은 null)
 */
export function computePoints(records, { admissionYear, currentOrdinal, required = 800 }) {
  const byTerm = new Map();
  const byCategory = {};
  for (const r of records) {
    const ord = termOrdinal(admissionYear, r.earnedYear, r.termCode);
    byTerm.set(ord, (byTerm.get(ord) ?? 0) + r.earnedPoints);
    byCategory[r.categoryName] = (byCategory[r.categoryName] ?? 0) + r.earnedPoints;
  }
  const cap = (ord) => (ord >= 8 ? 400 : 200);
  const terms = [];
  let carry = 0;
  let recognized = 0;
  const lastOrd = Math.max(0, ...byTerm.keys());
  // 마지막 기록 학기의 다음 학기까지 돌아야 그 학기 이월분이 인정됨(8학기를 넘겨서는 이월하지 않음)
  const endOrd = lastOrd < 8 ? lastOrd + 1 : lastOrd;
  for (let ord = 1; ord <= endOrd; ord++) {
    const raw = byTerm.get(ord) ?? 0;
    const got = Math.min(raw + carry, cap(ord));
    carry = Math.min(Math.max(0, raw - cap(ord)), 200); // 이번 학기에 새로 넘친 몫만 다음 학기로(이월분은 한 번만 이어짐)
    if (raw > 0 || got > 0) terms.push({ ordinal: ord, raw, recognized: got });
    recognized += got;
  }
  const rawTotal = [...byTerm.values()].reduce((s, v) => s + v, 0);

  // 남은 학기에 더 받을 수 있는 최대치로 800pt 달성 가능 여부(불가능한 추천을 하지 않기 위해)
  // required 가 null(입학년도에 맞는 졸업 요건 없음)이면 기준이 없어 안내하지 않음
  let guide = null;
  if (currentOrdinal != null && required != null) {
    const remainingTerms = Math.max(0, 8 - currentOrdinal + 1);
    let maxMore = 0;
    for (let ord = currentOrdinal; ord <= 8; ord++) maxMore += cap(ord);
    const remaining = Math.max(0, required - recognized);
    guide = { remainingPoints: remaining, remainingTerms, maxAchievable: maxMore, achievable: remaining <= maxMore };
  }
  return { required, recognized, raw: rawTotal, byCategory, terms, guide };
}
