// 가상 학생·졸업생 50명 생성 규칙 단위 테스트(DB 없이 실행)
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadAcademicData } from "../db/academic-data.js";
import { buildDummyStudents } from "../db/dummy-students.js";
import { computePoints } from "../src/graduation.js";

const data = loadAcademicData();
const dummy = buildDummyStudents(data);
const departmentOf = Object.fromEntries(data.tracks.map((t) => [t.code, t.department]));
const GATE = { MOBILE: "CTE0001", BIGDATA: "CTE0001", WEB: "CTE0002", DCVR: "CTE0002" };
const RETAKE = new Set(["C+", "C0", "D+", "D0", "F"]);

test("가상 계정 50명은 로그인 ID가 겹치지 않고 몇 번 만들어도 같은 결과", () => {
  assert.equal(dummy.accounts.length, 50);
  assert.equal(new Set(dummy.accounts.map((a) => a.loginId)).size, 50);
  assert.deepEqual(buildDummyStudents(data), dummy);
});

test("1트랙은 소속 학부 트랙, 두 트랙은 서로 다르고 1학년은 트랙 없음", () => {
  for (const a of dummy.accounts) {
    if (a.gradeLevel === 1) {
      assert.equal(a.primaryTrack, null, a.loginId);
      continue;
    }
    assert.equal(departmentOf[a.primaryTrack], a.department, a.loginId);
    assert.notEqual(a.primaryTrack, a.secondaryTrack, a.loginId);
  }
});

test("컴퓨터공학부 트랙을 고른 계정은 조건 과목을 B0 이상으로 이수", () => {
  for (const a of dummy.accounts.filter((x) => x.primaryTrack)) {
    for (const t of [a.primaryTrack, a.secondaryTrack].filter((x) => GATE[x])) {
      const record = dummy.records.find((r) => r[0] === a.loginId && r[1] === GATE[t]);
      assert.ok(record, `${a.loginId} ${t}`);
      assert.ok(["A+", "A0", "B+", "B0"].includes(record[4]), `${a.loginId} ${record[4]}`);
    }
  }
});

test("성적은 진행 중인 2026학년도 2학기 이후에 없고, 과목마다 한 번만 기록", () => {
  const seen = new Set();
  for (const [loginId, code, year, term] of dummy.records) {
    assert.ok(year < 2026 || (year === 2026 && term === "1"), `${loginId} ${code} ${year}-${term}`);
    assert.ok(!seen.has(`${loginId} ${code}`), `${loginId} ${code}`);
    seen.add(`${loginId} ${code}`);
    assert.ok(data.courses.some((c) => c.code === code), code);
  }
});

test("개설 기록이 한 학기뿐인 과목은 그 학기에만 이수, 계획", () => {
  const onlyTerm = new Map();
  for (const c of data.courses) {
    const terms = new Set(c.offeredTerms.map((o) => o.termCode).filter((t) => t === "1" || t === "2"));
    if (terms.size === 1) onlyTerm.set(c.code, [...terms][0]);
  }
  for (const [loginId, code, , term] of dummy.records) {
    if (onlyTerm.has(code)) assert.equal(term, onlyTerm.get(code), `${loginId} ${code}`);
  }
  for (const r of dummy.roadmaps) {
    for (const [, term, code] of r.items) {
      if (onlyTerm.has(code)) assert.equal(term, onlyTerm.get(code), `${r.owner} ${code}`);
    }
  }
});

test("공개 목록에 나오는 가상 로드맵은 30개 이하이고 계정마다 대표는 1개", () => {
  const listed = dummy.roadmaps.filter((r) => ["PUBLIC", "ANONYMOUS"].includes(r.visibility));
  assert.ok(listed.length > 0 && listed.length <= 30, String(listed.length));
  for (const a of dummy.accounts) {
    assert.equal(dummy.roadmaps.filter((r) => r.owner === a.loginId && r.isRepresentative).length, 1, a.loginId);
  }
});

test("트랙을 고른 40명은 같은 학부 조합과 다른 학부 조합이 대략 절반씩", () => {
  const tracked = dummy.accounts.filter((a) => a.primaryTrack);
  assert.equal(tracked.length, 40);
  const same = tracked.filter((a) => departmentOf[a.primaryTrack] === departmentOf[a.secondaryTrack]).length;
  assert.ok(same >= 14 && same <= 26, String(same));
});

test("C+ 이하 성적은 전체의 15% 이하이고 한 사람에 3과목까지", () => {
  const low = dummy.records.filter((r) => RETAKE.has(r[4]));
  assert.ok(low.length / dummy.records.length <= 0.15, `${low.length}/${dummy.records.length}`);
  for (const a of dummy.accounts) {
    assert.ok(low.filter((r) => r[0] === a.loginId).length <= 3, a.loginId);
  }
});

test("3명은 한 학기 200pt를 넘겨 남은 몫이 다음 학기로 이월", () => {
  const over = dummy.accounts.filter((a) => dummy.points.some((p) => p[0] === a.loginId && p[4] > 200));
  assert.equal(over.length, 3);
  for (const a of over) {
    const records = dummy.points
      .filter((p) => p[0] === a.loginId)
      .map(([, , earnedYear, termCode, earnedPoints]) => ({ earnedYear, termCode, earnedPoints, categoryName: "A" }));
    const { terms } = computePoints(records, { admissionYear: a.admissionYear, currentOrdinal: null });
    const overIndex = terms.findIndex((t) => t.raw > 200);
    assert.equal(terms[overIndex].recognized, 200, a.loginId);
    assert.ok(terms[overIndex + 1].recognized > terms[overIndex + 1].raw, a.loginId);
  }
});
