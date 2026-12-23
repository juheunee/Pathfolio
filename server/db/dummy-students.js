// 가상 학생·졸업생 50명 생성(공개 목록, 집계, 라운지, 추천 시연용). DB 없이 값만 만들고 적재는 seed.js
// 고정 난수라 몇 번 실행해도 같은 결과. 이름, 성적, 포인트, 로드맵은 모두 지어낸 값(isSample)
// 기준 학기는 시연 계정과 같은 2026학년도 2학기(진행 중이라 성적 없음)

import { CREDIT_LIMITS } from "../src/plan-check.js";

const CURRENT_YEAR = 2026;

// 학부 순환(10명마다 컴공 4, 사회과학 3, ICT디자인 2, 기계전자 1)
const DEPARTMENT_CYCLE = [
  "컴퓨터공학부", "사회과학부", "컴퓨터공학부", "ICT디자인학부", "사회과학부",
  "컴퓨터공학부", "기계전자공학부", "사회과학부", "컴퓨터공학부", "ICT디자인학부",
];

// 컴공 트랙 선택 조건 과목(23학번 이후 B0 이상, 학업이수가이드 37쪽)
const TRACK_GATE = { MOBILE: "CTE0001", BIGDATA: "CTE0001", WEB: "CTE0002", DCVR: "CTE0002" };
const GATE_GRADES = ["A+", "A0", "B+", "B0"];

// 성적 분포(가상). C+ 이하(재수강 대상) 가중치 15%에 한 사람 3과목 상한이라 실제로는 약 11%
const GRADES = [["A+", 16], ["A0", 24], ["B+", 27], ["B0", 18], ["C+", 7], ["C0", 4], ["D+", 2], ["F", 2]];
const RETAKE_GRADES = new Set(["C+", "C0", "D+", "D0", "F"]);
const MAX_RETAKE_PER_STUDENT = 3;

// 학기당 200pt 상한을 넘겨 다음 학기로 이월되는 계정(3학년, 4학년, 졸업생 각 1명): 계정 순번 → 2번째 확정 학기 포인트
const CARRYOVER_POINTS = { 21: 260, 33: 300, 44: 280 };

// 1트랙별 희망 직무(가상)
export const JOB_BY_TRACK = {
  MOBILE: ["모바일 앱 개발자", "IT"],
  WEB: ["웹 백엔드 개발자", "IT"],
  BIGDATA: ["데이터 분석가", "데이터"],
  DCVR: ["가상현실 콘텐츠 개발자", "IT"],
  ELEC: ["전자회로 설계 엔지니어", "전자"],
  UXUI: ["UX/UI 디자이너", "디자인"],
  VISUAL: ["시각 디자이너", "디자인"],
  BA: ["비즈니스 데이터 분석가", "데이터"],
  BIZMGMT: ["경영기획 담당자", "경영"],
  PUBADMIN: ["공공기관 행정직", "공공"],
};

const EXTERNAL_TITLES = ["전공 동아리 활동", "교내 공모전 출품", "현장실습 지원", "학습 멘토링 참여", "자격증 시험 준비", "해외 단기연수"];
const SURNAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임"];
const NAME_FIRST = ["민", "서", "지", "도", "하", "예", "수", "주", "윤", "시"];
const NAME_SECOND = ["준", "윤", "우", "아", "린", "원", "호", "은", "현", "빈"];

const TRACK_CREDITS = 39;

// 고정 시드 난수(mulberry32)
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param data loadAcademicData() 결과 */
export function buildDummyStudents(data) {
  const rnd = random(20261219);
  const pick = (list, r = rnd) => list[Math.floor(r() * list.length)];
  // 제자리 섞기(Fisher-Yates)
  const shuffle = (list) => {
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    return list;
  };
  // 트랙 선택 전용 난수(과목 데이터가 늘어도 조합 분포가 바뀌지 않게 분리)
  const trackRnd = random(20261220);
  // 교양 선택 전용 난수(전공 과목, 성적 분포가 바뀌지 않게 분리)
  const liberalRnd = random(20261223);
  // 책자 3개 연도의 2학기에 모두 열린 3학점 선택필수교양
  const liberalElectives = data.courses.filter((c) => c.liberalArea && c.credits === 3 &&
    [2024, 2025, 2026].every((y) => c.offeredTerms.some((o) => o.academicYear === y && o.termCode === "2")));
  const grade = () => {
    let r = rnd() * 100;
    for (const [letter, weight] of GRADES) if ((r -= weight) < 0) return letter;
    return "B0";
  };

  const tracksOf = (department) => data.tracks.filter((t) => t.department === department).map((t) => t.code);
  const rulesOf = (track) => data.rules.filter((r) => r.track === track);
  const courseByCode = new Map(data.courses.map((c) => [c.code, c]));
  // 개설 기록이 1학기나 2학기 한쪽뿐이면 그 학기(책자에 없는 학기에 넣지 않음), 양쪽이면 null
  const onlyTerm = (code) => {
    const terms = new Set((courseByCode.get(code)?.offeredTerms ?? []).map((o) => o.termCode).filter((t) => t === "1" || t === "2"));
    return terms.size === 1 ? [...terms][0] : null;
  };
  // 1트랙은 소속 학부 안, 2트랙은 트랙이 2개 이상인 학부면 55% 확률로 같은 학부(트랙 1개인 기계전자공학부까지 합쳐 대략 절반)
  const chooseTracks = (department) => {
    const own = tracksOf(department);
    const primary = pick(own, trackRnd);
    const sameDept = own.filter((t) => t !== primary);
    const otherDept = data.tracks.filter((t) => t.department !== department).map((t) => t.code);
    return [primary, sameDept.length > 0 && trackRnd() < 0.55 ? pick(sameDept, trackRnd) : pick(otherDept, trackRnd)];
  };

  const accounts = [];
  const records = [];
  const points = [];
  const roadmaps = [];

  for (let i = 0; i < 50; i++) {
    const loginId = `sample-${String(i + 1).padStart(3, "0")}`;
    const department = DEPARTMENT_CYCLE[i % 10];
    const cohort = Math.floor(i / 10); // 0~3: 1~4학년, 4: 졸업생
    const isAlumni = cohort === 4;
    const gradeLevel = isAlumni ? null : cohort + 1;
    const admissionYear = isAlumni ? 2018 + (i % 5) : CURRENT_YEAR - cohort;
    const tracks = chooseTracks(department);
    const hasTracks = gradeLevel !== 1; // 트랙은 2학년 진학 때 선택
    const displayName = SURNAMES[(i * 7) % 10] + NAME_FIRST[i % 10] + NAME_SECOND[(Math.floor(i / 10) + 3 * (i % 10)) % 10];
    const job = JOB_BY_TRACK[tracks[0]][0];

    accounts.push({
      loginId, displayName, department, admissionYear, gradeLevel,
      role: isAlumni ? "ALUMNI" : "STUDENT",
      currentTermCode: isAlumni ? null : "2",
      primaryTrack: hasTracks ? tracks[0] : null,
      secondaryTrack: hasTracks ? tracks[1] : null,
      careerTitle: isAlumni ? job : null,
    });

    // 성적이 확정된 학기: 졸업생 8학기, 재학생은 입학부터 2026-1 까지
    const doneTerms = [];
    for (let y = admissionYear; y < admissionYear + 4; y++) {
      for (const t of ["1", "2"]) if (isAlumni || y < CURRENT_YEAR || (y === CURRENT_YEAR && t === "1")) doneTerms.push([y, t]);
    }

    // 들을 과목: 트랙 선택 조건 과목 먼저, 이어서 1, 2트랙 규칙 과목(앞 트랙 우선 인정), 교양 2과목
    const plan = new Map(); // 과목 코드 → { year: 학년, term, category, track }
    const load = new Map(); // "학년-학기" → 넣은 학점
    // 정규학기 상한 18학점(plan-check 의 CREDIT_LIMITS)을 넘으면 다음 학년 같은 학기로 미룸
    const add = (code, year, term, category, track) => {
      if (plan.has(code)) return;
      const credits = courseByCode.get(code)?.credits ?? 3;
      while (year < 4 && (load.get(`${year}-${term}`) ?? 0) + credits > CREDIT_LIMITS[term].limit) year++;
      load.set(`${year}-${term}`, (load.get(`${year}-${term}`) ?? 0) + credits);
      plan.set(code, { year, term, category, track });
    };
    for (const t of tracks) {
      const gate = TRACK_GATE[t];
      const gateRule = gate && rulesOf(t).find((r) => r.course === gate);
      if (gateRule) add(gate, 1, "1", gateRule.category, t);
    }
    if (hasTracks) {
      // 트랙마다 전기, 전필 전부와 전선 일부를 트랙 이수 학점 39(학업이수가이드 25쪽)까지
      for (const t of tracks) {
        // IPP 과목은 IPP 일학습병행 참여 학생 지정과목이라 제외(학업이수가이드 48쪽)
        const rules = rulesOf(t).filter((r) => !courseByCode.get(r.course)?.name.endsWith("(IPP)"));
        const electives = shuffle(rules.filter((r) => r.category === "MAJOR_ELECTIVE"));
        let credits = 0;
        for (const r of [...rules.filter((r) => r.category !== "MAJOR_ELECTIVE"), ...electives]) {
          // 먼저 넣은 트랙 선택 조건 과목도 이 트랙 학점으로 셈
          if (plan.has(r.course)) {
            if (plan.get(r.course).track === t) credits += courseByCode.get(r.course)?.credits ?? 3;
            continue;
          }
          if (r.category === "MAJOR_ELECTIVE" && credits >= TRACK_CREDITS) continue;
          add(r.course, r.recommendedYear ?? 2 + Math.floor(rnd() * 2), String(r.recommendedSemester ?? onlyTerm(r.course) ?? (rnd() < 0.5 ? 1 : 2)), r.category, t);
          credits += courseByCode.get(r.course)?.credits ?? 3;
        }
      }
    } else {
      // 1학년은 트랙 전이라 소속 학부 기초 과목 하나만(인정 트랙 없음)
      const basic = rulesOf(tracks[0]).find((r) => r.category === "MAJOR_BASIC");
      if (basic) add(basic.course, 1, onlyTerm(basic.course) ?? "1", "MAJOR_BASIC", null);
    }
    // 1학년 1학기 영어는 IT공과대학 독해/작문(REQ0311~3), 나머지 단과대학 청취/회화(REQ0421~3). 끝자리는 등급(학업이수가이드 14쪽)
    const english = ["컴퓨터공학부", "기계전자공학부"].includes(department) ? "REQ031" : "REQ042";
    add(english + pick([1, 2, 3], liberalRnd), 1, "1", "LIBERAL_REQUIRED", null);
    add(pick(liberalElectives, liberalRnd).code, 1, "2", "LIBERAL_DISTRIBUTION", null);

    // 확정 학기 안이면 성적 원장, 아니면 로드맵 계획 카드
    const items = [];
    let retakes = 0;
    for (const [code, p] of plan) {
      const index = Math.min((p.year - 1) * 2 + (p.term === "1" ? 0 : 1), 7);
      const planYear = Math.floor(index / 2) + 1;
      const termCode = index % 2 === 0 ? "1" : "2";
      if (index < doneTerms.length) {
        const [takenYear, term] = doneTerms[index];
        let letter = TRACK_GATE[p.track] === code ? pick(GATE_GRADES) : grade();
        if (RETAKE_GRADES.has(letter) && ++retakes > MAX_RETAKE_PER_STUDENT) letter = pick(["B+", "B0"]);
        records.push([loginId, code, takenYear, term, letter, p.category, hasTracks ? p.track : null]);
      }
      items.push([planYear, termCode, code]);
    }
    for (const title of shuffle([...EXTERNAL_TITLES]).slice(0, 2)) items.push([1 + Math.floor(rnd() * 4), rnd() < 0.5 ? "1" : "2", null, title]);

    // 비교과 포인트: 확정 학기마다 0~200pt(10 단위), 이월 계정은 2번째 학기에 200pt 초과, 3번째 학기는 이월분이 들어갈 여유(100pt)
    for (const [k, [y, t]] of doneTerms.entries()) {
      let earned = Math.round(rnd() * 20) * 10;
      if (CARRYOVER_POINTS[i] && k === 1) earned = CARRYOVER_POINTS[i];
      if (CARRYOVER_POINTS[i] && k === 2) earned = 100;
      points.push([loginId, Math.floor(rnd() * data.extracurricular.length), y, t, earned]);
    }

    // 공개 범위: 졸업생 PUBLIC 6, ANONYMOUS 2, FRIENDS 2 / 재학생 ANONYMOUS 10, PUBLIC 5, 나머지 FRIENDS, PRIVATE
    const visibility = isAlumni
      ? ["PUBLIC", "PUBLIC", "PUBLIC", "ANONYMOUS", "FRIENDS"][i % 5]
      : [["ANONYMOUS"], ["FRIENDS"], ["PRIVATE"], [i % 8 === 3 ? "PUBLIC" : "FRIENDS"]][i % 4][0];
    const trackName = (code) => data.tracks.find((t) => t.code === code).name.replace(/트랙$/, "");
    roadmaps.push({
      owner: loginId,
      title: `${trackName(tracks[0])}, ${trackName(tracks[1])} ${isAlumni ? "취업 로드맵" : "계획"}`,
      tracks, job, visibility, showName: visibility === "PUBLIC", isRepresentative: true, items,
      milestones: [[1, "EMPLOYMENT", `${job} 취업`], ...(rnd() < 0.5 ? [[2, "CERTIFICATE", "직무 관련 자격증 취득"]] : [])],
    });
    // 재학생 일부는 다른 조합의 비공개 비교 로드맵 1개 더
    if (!isAlumni && i % 7 === 0) {
      const other = chooseTracks(department);
      if (other.join() !== tracks.join()) {
        roadmaps.push({
          owner: loginId, title: "다른 조합 비교 계획", tracks: other, job: JOB_BY_TRACK[other[0]][0],
          visibility: "PRIVATE", showName: false, isRepresentative: false, items: [], milestones: [],
        });
      }
    }
  }

  // 로드맵 넣는 순서를 섞어 최신순 목록에서 학년, 학부, 공개 범위가 규칙적으로 반복되지 않게 함
  shuffle(roadmaps);
  return { accounts, records, points, roadmaps };
}
