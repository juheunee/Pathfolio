// 가상 학생·졸업생 생성(공개 목록, 집계, 라운지, 추천 시연용). DB 없이 값만 만들고 적재는 seed.js
// 기본 50명(재학생 40, 졸업생 10)에 졸업생 진로 보충 40명(트랙마다 4명)을 따로 덧붙임(인기 직무·선배 마일스톤 추천 표본)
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

// 보충 졸업생의 트랙별 대체 직무(가상). 1트랙 직무 하나로만 고정되지 않게 트랙마다 하나씩 더 둠
export const ALT_JOB_BY_TRACK = {
  MOBILE: ["프론트엔드 개발자", "IT"],
  WEB: ["프론트엔드 개발자", "IT"],
  BIGDATA: ["데이터 엔지니어", "데이터"],
  DCVR: ["게임 클라이언트 개발자", "IT"],
  ELEC: ["임베디드 소프트웨어 개발자", "전자"],
  UXUI: ["서비스 기획자", "기획"],
  VISUAL: ["브랜드 디자이너", "디자인"],
  BA: ["데이터 분석가", "데이터"],
  BIZMGMT: ["서비스 기획자", "기획"],
  PUBADMIN: ["공기업 사무직", "공공"],
};

// 직무별 마일스톤 후보(가상 시연 데이터): [졸업 후 연차, 종류, 제목, 가중치]. 자격증·시험 이름은 실제 국가·민간 자격 명칭
const COMMON_MILESTONES = [[1, "EXAM", "TOEIC 800점 이상", 2], [3, "JOB_CHANGE", "경력 3년차 이직", 1], [2, "GRAD_SCHOOL", "대학원 석사 진학", 1]];
const MILESTONES_BY_JOB = {
  "모바일 앱 개발자": [[1, "CERTIFICATE", "정보처리기사", 4], [2, "OTHER", "개인 앱 스토어 출시", 3]],
  "웹 백엔드 개발자": [[1, "CERTIFICATE", "정보처리기사", 4], [1, "CERTIFICATE", "SQL 개발자(SQLD)", 3], [2, "CERTIFICATE", "AWS Certified Cloud Practitioner", 2]],
  "프론트엔드 개발자": [[1, "CERTIFICATE", "정보처리기사", 4], [2, "OTHER", "오픈소스 프로젝트 기여", 2]],
  "데이터 분석가": [[1, "CERTIFICATE", "데이터분석 준전문가(ADsP)", 4], [1, "CERTIFICATE", "SQL 개발자(SQLD)", 3], [2, "CERTIFICATE", "빅데이터분석기사", 3]],
  "데이터 엔지니어": [[1, "CERTIFICATE", "정보처리기사", 3], [1, "CERTIFICATE", "SQL 개발자(SQLD)", 3], [2, "CERTIFICATE", "리눅스마스터 2급", 2]],
  "비즈니스 데이터 분석가": [[1, "CERTIFICATE", "데이터분석 준전문가(ADsP)", 4], [1, "CERTIFICATE", "컴퓨터활용능력 1급", 3]],
  "가상현실 콘텐츠 개발자": [[1, "CERTIFICATE", "정보처리기사", 2], [2, "OTHER", "VR 콘텐츠 공모전 수상", 3]],
  "게임 클라이언트 개발자": [[1, "CERTIFICATE", "정보처리기사", 2], [2, "OTHER", "인디 게임 출시", 3]],
  "전자회로 설계 엔지니어": [[1, "CERTIFICATE", "전자기사", 4], [2, "GRAD_SCHOOL", "대학원 석사 진학", 2]],
  "임베디드 소프트웨어 개발자": [[1, "CERTIFICATE", "임베디드기사", 3], [1, "CERTIFICATE", "정보처리기사", 3]],
  "UX/UI 디자이너": [[1, "CERTIFICATE", "GTQ 1급", 3], [2, "OTHER", "포트폴리오 사이트 개설", 3]],
  "서비스 기획자": [[1, "CERTIFICATE", "컴퓨터활용능력 1급", 2], [2, "OTHER", "서비스 기획 공모전 수상", 2]],
  "시각 디자이너": [[1, "CERTIFICATE", "시각디자인기사", 3], [1, "CERTIFICATE", "GTQ 1급", 3]],
  "브랜드 디자이너": [[1, "CERTIFICATE", "시각디자인기사", 3], [2, "OTHER", "브랜드 리뉴얼 프로젝트 참여", 2]],
  "경영기획 담당자": [[1, "CERTIFICATE", "컴퓨터활용능력 1급", 3], [2, "GRAD_SCHOOL", "MBA 진학", 1]],
  "공공기관 행정직": [[1, "EXAM", "NCS 직업기초능력평가 응시", 4], [1, "CERTIFICATE", "한국사능력검정시험 1급", 4], [1, "CERTIFICATE", "컴퓨터활용능력 1급", 3]],
  "공기업 사무직": [[1, "EXAM", "NCS 직업기초능력평가 응시", 4], [1, "CERTIFICATE", "한국사능력검정시험 1급", 3]],
};

// 직무별 3~5년 차 목표 후보(가상): [연차, 종류, 제목, 가중치]. 졸업생 절반 정도에만 넣음
const LATER_GOALS_BY_JOB = {
  "모바일 앱 개발자": [[3, "OTHER", "앱 성능 개선 프로젝트 주도", 1], [4, "OTHER", "신규 앱 서비스 개발 리드", 3], [4, "JOB_CHANGE", "모바일 서비스 기업 이직", 1], [5, "OTHER", "모바일 개발 파트 리드", 3], [5, "OTHER", "개발자 콘퍼런스 발표", 1]],
  "웹 백엔드 개발자": [[3, "OTHER", "대용량 트래픽 처리 프로젝트 참여", 1], [4, "OTHER", "신규 서비스 백엔드 개발 리드", 3], [4, "JOB_CHANGE", "클라우드 기반 서비스 기업 이직", 1], [5, "OTHER", "백엔드 개발 파트 리드", 3], [5, "OTHER", "개발자 콘퍼런스 발표", 1]],
  "프론트엔드 개발자": [[3, "OTHER", "웹 접근성 개선 프로젝트 주도", 1], [4, "OTHER", "신규 서비스 화면 개발 리드", 2], [4, "OTHER", "공용 UI 컴포넌트 구축", 1], [5, "OTHER", "프론트엔드 개발 파트 리드", 1]],
  "데이터 분석가": [[3, "OTHER", "사내 지표 대시보드 구축", 1], [4, "OTHER", "데이터 분석 프로젝트 리드", 3], [4, "JOB_CHANGE", "데이터 전문 기업 이직", 1], [5, "OTHER", "데이터 분석 파트 리드", 3], [5, "OTHER", "분석 사례 콘퍼런스 발표", 1]],
  "데이터 엔지니어": [[3, "OTHER", "데이터 수집 자동화 프로젝트 주도", 1], [4, "OTHER", "데이터 웨어하우스 구축 리드", 1], [5, "OTHER", "데이터 플랫폼 파트 리드", 1]],
  "비즈니스 데이터 분석가": [[3, "OTHER", "매출 예측 모델 실무 적용", 1], [4, "OTHER", "사업 지표 관리 체계 구축", 1], [5, "OTHER", "비즈니스 분석 파트 리드", 2], [5, "OTHER", "데이터 기반 사업 전략 담당", 1]],
  "가상현실 콘텐츠 개발자": [[3, "OTHER", "VR 콘텐츠 정식 출시 참여", 1], [4, "OTHER", "신규 VR 콘텐츠 개발 리드", 1], [5, "OTHER", "실감형 콘텐츠 프로젝트 총괄", 2], [5, "OTHER", "콘텐츠 스튜디오 창업", 1]],
  "게임 클라이언트 개발자": [[3, "OTHER", "출시 게임 업데이트 개발 담당", 1], [4, "OTHER", "신규 게임 개발 리드", 1], [5, "OTHER", "게임 클라이언트 파트 리드", 1]],
  "전자회로 설계 엔지니어": [[3, "OTHER", "양산 제품 회로 설계 참여", 1], [4, "OTHER", "신제품 회로 설계 리드", 1], [4, "OTHER", "회로 검증 절차 개선 담당", 1], [5, "OTHER", "회로 설계 파트 리드", 1]],
  "임베디드 소프트웨어 개발자": [[3, "OTHER", "제품 펌웨어 개발 담당", 1], [4, "OTHER", "신제품 펌웨어 개발 리드", 1], [5, "OTHER", "임베디드 개발 파트 리드", 1]],
  "UX/UI 디자이너": [[3, "OTHER", "사용자 조사 기반 서비스 개편 참여", 1], [4, "OTHER", "디자인 시스템 구축", 3], [4, "OTHER", "신규 서비스 UX 디자인 리드", 1], [5, "OTHER", "UX 디자인 파트 리드", 2], [5, "OTHER", "프리랜서 디자이너 독립", 1]],
  "서비스 기획자": [[3, "OTHER", "신규 기능 기획 담당", 1], [4, "OTHER", "신규 서비스 출시 기획 리드", 1], [5, "OTHER", "서비스 기획 파트 리드", 1]],
  "시각 디자이너": [[3, "OTHER", "브랜드 캠페인 디자인 담당", 1], [3, "OTHER", "제품 패키지 디자인 프로젝트 참여", 1], [4, "OTHER", "브랜드 디자인 가이드 구축", 1], [5, "OTHER", "아트 디렉터 역할 담당", 2], [5, "OTHER", "개인 디자인 스튜디오 창업", 1]],
  "브랜드 디자이너": [[3, "OTHER", "브랜드 캠페인 디자인 담당", 1], [4, "OTHER", "신규 브랜드 출시 디자인 리드", 1], [5, "OTHER", "브랜드 디자인 파트 리드", 1]],
  "경영기획 담당자": [[3, "OTHER", "연간 사업계획 수립 참여", 1], [4, "OTHER", "신사업 기획 프로젝트 리드", 1], [5, "OTHER", "경영기획 파트 리드", 1]],
  "공공기관 행정직": [[3, "OTHER", "민원 업무 개선 과제 참여", 1], [4, "OTHER", "정책 사업 담당", 1], [5, "OTHER", "정책 기획 부서 이동", 1], [5, "OTHER", "주민 참여 사업 총괄", 1]],
  "공기업 사무직": [[3, "OTHER", "경영평가 대응 업무 참여", 1], [4, "OTHER", "지역 협력 사업 담당", 1], [5, "OTHER", "사업 관리 부서 이동", 1]],
};

// 처음부터 추천 로드맵으로 지정할 졸업생과 추천 이유. 전체 공개 로드맵만, 이유는 로드맵에 실제로 담긴 과목·활동·목표 기준
const RECOMMENDATION_NOTES = {
  "alumni-001": "2학년 모바일 기초에서 안드로이드, iOS, 캡스톤디자인까지 단계적으로 이어지고, 졸업 후 앱 출시 목표까지 연결한 계획입니다.",
  "alumni-006": "2학년 프로젝트, 3학년 스튜디오, 4학년 캡스톤디자인 순서로 실습을 쌓고, 3학년에 교내 공모전 출품을 넣은 계획입니다.",
  "alumni-008": "데이터 분석 과목과 웹 개발 과목을 함께 이수해 서로 다른 학부의 트랙을 조합한 계획입니다.",
};

// 기본 50명 로드맵의 자격증 마일스톤 제목(직무 대표 자격증, 없으면 기존 문구)
const certificateOf = (job) => MILESTONES_BY_JOB[job]?.find((m) => m[1] === "CERTIFICATE")?.[2] ?? "직무 관련 자격증 취득";

const SUPPLEMENT_PER_TRACK = 4;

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
  // 보충 졸업생은 아래에서 난수를 새 시드로 바꿔 만들어 기본 50명 결과가 바뀌지 않게 함
  let rnd = random(20261219);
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
  let trackRnd = random(20261220);
  // 교양 선택 전용 난수(전공 과목, 성적 분포가 바뀌지 않게 분리)
  let liberalRnd = random(20261223);
  // 졸업생 졸업 요건 보충 전용 난수(다른 난수를 쓰지 않아 재학생 데이터와 로드맵 순서가 바뀌지 않음)
  const fillRnd = random(20261229);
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

  const programs = data.extracurricular.flatMap((c) => c.programs);
  const accounts = [];
  const records = [];
  const points = [];
  const roadmaps = [];

  // 한 사람의 계정, 성적 원장, 비교과 포인트, 대표 로드맵. extra 는 보충 졸업생용(1트랙, 직무, 이름, 공개 범위, 마일스톤 지정)
  const makePerson = (i, extra = null) => {
    const loginId = extra?.loginId ?? `sample-${String(i + 1).padStart(3, "0")}`;
    const department = extra?.department ?? DEPARTMENT_CYCLE[i % 10];
    const cohort = extra ? 4 : Math.floor(i / 10); // 0~3: 1~4학년, 4: 졸업생
    const isAlumni = cohort === 4;
    const gradeLevel = isAlumni ? null : cohort + 1;
    // 졸업생은 19~22학번(교양 28학점·3영역 요건이 같은 구간, 학업이수가이드 17쪽)
    const admissionYear = extra?.admissionYear ?? (isAlumni ? 2019 + (i % 4) : CURRENT_YEAR - cohort);
    const tracks = extra ? extra.chooseTracks() : chooseTracks(department);
    const hasTracks = gradeLevel !== 1; // 트랙은 2학년 진학 때 선택
    const displayName = extra?.displayName ?? SURNAMES[(i * 7) % 10] + NAME_FIRST[i % 10] + NAME_SECOND[(Math.floor(i / 10) + 3 * (i % 10)) % 10];
    const job = extra?.job ?? JOB_BY_TRACK[tracks[0]][0];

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

    // 트랙을 고른 재학생(계획 포함)과 졸업생은 졸업 요건을 모두 채운 상태로 보충
    // 트랙별 전기 3·전필 15·전선 21(최소 이수 학점, 학업이수가이드 24쪽), 교양(24학번 이후 31·19~23학번 28), 총 130
    // 확정 학기에 놓인 과목은 성적 원장, 남은 학기는 로드맵 계획 카드가 됨
    if (isAlumni || hasTracks) {
      const creditsOf = (code) => courseByCode.get(code)?.credits ?? 3;
      // 학기 상한 18학점 안에서 빈 학기에 배치(개설 학기가 한쪽뿐이면 그 학기만)
      const place = (code, category, track) => {
        if (plan.has(code)) return false;
        const credits = creditsOf(code);
        const terms = onlyTerm(code) ? [onlyTerm(code)] : ["1", "2"];
        const slots = [];
        for (let y = 1; y <= 4; y++) {
          for (const t of terms) if ((load.get(`${y}-${t}`) ?? 0) + credits <= CREDIT_LIMITS[t].limit) slots.push([y, t]);
        }
        if (slots.length === 0) return false;
        const [y, t] = slots[Math.floor(fillRnd() * slots.length)];
        load.set(`${y}-${t}`, (load.get(`${y}-${t}`) ?? 0) + credits);
        plan.set(code, { year: y, term: t, category, track, fill: true });
        return true;
      };
      const planned = (pred) => [...plan].filter(([, p]) => pred(p)).reduce((sum, [code]) => sum + creditsOf(code), 0);
      const fillShuffle = (list) => list.map((v) => [fillRnd(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
      for (const t of tracks) {
        const rules = rulesOf(t).filter((r) => !courseByCode.get(r.course)?.name.endsWith("(IPP)"));
        for (const [category, need] of [["MAJOR_BASIC", 3], ["MAJOR_REQUIRED", 15], ["MAJOR_ELECTIVE", 21]]) {
          for (const r of fillShuffle(rules.filter((r) => r.category === category))) {
            if (planned((p) => p.track === t && p.category === category) >= need) break;
            place(r.course, category, t);
          }
        }
      }
      // 24학번 이후 교양필수 13: 영어 두 과목(같은 등급의 독해/작문·청취/회화) + 한성 이마기난스, 사고와 표현, AI와 SW 기초(학업이수가이드 15쪽)
      if (admissionYear >= 2024) {
        const taken = [...plan.keys()].find((code) => /^REQ0(31|42)[123]$/.test(code));
        if (taken) place(taken.replace(/^REQ0(31|42)/, (m, series) => (series === "31" ? "REQ042" : "REQ031")), "LIBERAL_REQUIRED", null);
        for (const code of ["GEN0924", "GEN0925", "GEN0926"]) place(code, "LIBERAL_REQUIRED", null);
      }
      // 선택필수교양 4영역·15학점 이상, 교양 합계 32학점 이상(요건 31·28에 여유)
      const distribution = data.courses.filter((c) => c.liberalCategory === "LIBERAL_DISTRIBUTION" && c.credits === 3);
      const areas = () => new Set([...plan.keys()].map((code) => courseByCode.get(code)).filter((c) => c?.liberalCategory === "LIBERAL_DISTRIBUTION").map((c) => c.liberalArea));
      const liberal = () => planned((p) => p.category.startsWith("LIBERAL"));
      const distributionCredits = () => planned((p) => p.category === "LIBERAL_DISTRIBUTION");
      for (const c of fillShuffle(distribution)) {
        if (areas().size >= 4 && distributionCredits() >= 15 && liberal() >= 29) break;
        if (areas().size < 4 && areas().has(c.liberalArea)) continue;
        place(c.code, "LIBERAL_DISTRIBUTION", null);
      }
      // 총 132학점까지 교양 자율선택 2과목, 이어서 다른 트랙 전공과목(일반선택, 인정 트랙 없음)
      const total = () => planned(() => true);
      for (const c of fillShuffle(data.courses.filter((c) => c.liberalCategory === "LIBERAL_GENERAL" && c.credits === 3)).slice(0, 2)) {
        place(c.code, "LIBERAL_GENERAL", null);
      }
      const ownCourses = new Set(tracks.flatMap((t) => rulesOf(t).map((r) => r.course)));
      const others = [...new Set(data.rules.filter((r) => !ownCourses.has(r.course)).map((r) => r.course))]
        .filter((code) => !courseByCode.get(code)?.name.endsWith("(IPP)"));
      for (const code of fillShuffle(others)) {
        if (total() >= 132) break;
        place(code, "GENERAL_ELECTIVE", null);
      }
    }

    // 확정 학기 안이면 성적 원장, 아니면 로드맵 계획 카드
    const items = [];
    let retakes = 0;
    for (const [code, p] of plan) {
      const index = Math.min((p.year - 1) * 2 + (p.term === "1" ? 0 : 1), 7);
      const planYear = Math.floor(index / 2) + 1;
      const termCode = index % 2 === 0 ? "1" : "2";
      if (index < doneTerms.length) {
        const [takenYear, term] = doneTerms[index];
        // 보충 과목 성적은 보충 전용 난수로(기존 난수 순서를 지켜 다른 계정 데이터가 바뀌지 않게), 재수강 대상 성적 없이
        let letter = p.fill ? GATE_GRADES[Math.floor(fillRnd() * GATE_GRADES.length)]
          : TRACK_GATE[p.track] === code ? pick(GATE_GRADES) : grade();
        if (RETAKE_GRADES.has(letter) && ++retakes > MAX_RETAKE_PER_STUDENT) letter = pick(["B+", "B0"]);
        // 졸업생은 F 과목을 재수강해 통과한 것으로 보고 C0(졸업 요건을 채운 상태 유지)
        if (isAlumni && letter === "F") letter = "C0";
        records.push([loginId, code, takenYear, term, letter, p.category, hasTracks ? p.track : null]);
      }
      items.push([planYear, termCode, code]);
    }
    for (const title of shuffle([...EXTERNAL_TITLES]).slice(0, 2)) items.push([1 + Math.floor(rnd() * 4), rnd() < 0.5 ? "1" : "2", null, title]);

    // 비교과 활동: 확정 학기마다 목표 포인트를 넘지 않게 그 학기에 운영하는 프로그램을 담음. 한 사람은 같은 프로그램을 한 번만 이수
    // 목표 포인트는 0~200pt(10 단위), 이월 계정은 2번째 학기에 200pt 초과, 3번째 학기는 이월분이 들어갈 여유(100pt)
    const joined = new Set();
    for (const [k, [y, t]] of doneTerms.entries()) {
      let earned = Math.round(rnd() * 20) * 10;
      if (!extra && CARRYOVER_POINTS[i] && k === 1) earned = CARRYOVER_POINTS[i];
      if (!extra && CARRYOVER_POINTS[i] && k === 2) earned = 100;
      // 졸업생은 800pt 를 채운 상태: 학기마다 100~200pt(난수 값은 그대로 쓰고 범위만 바꿈)
      else if (isAlumni && !(CARRYOVER_POINTS[i] && !extra && k === 1)) earned = 100 + Math.round(earned / 20) * 10;
      // 학기마다 별도 난수를 써서 프로그램이 늘거나 줄어도 공개 범위, 마일스톤은 그대로 유지
      const activityRnd = random(Math.floor(rnd() * 2 ** 32));
      const open = programs.filter((p) => p.offeredTerm === t && !joined.has(p.title));
      for (const [, p] of open.map((p) => [activityRnd(), p]).sort((a, b) => a[0] - b[0])) {
        if (p.points > earned) continue;
        earned -= p.points;
        joined.add(p.title);
        points.push([loginId, p.title, y, t, p.points]);
      }
    }

    // 공개 범위: 졸업생 PUBLIC 6, ANONYMOUS 2, FRIENDS 2 / 재학생 ANONYMOUS 10, PUBLIC 5, 나머지 FRIENDS, PRIVATE
    const visibility = extra?.visibility ?? (isAlumni
      ? ["PUBLIC", "PUBLIC", "PUBLIC", "ANONYMOUS", "FRIENDS"][i % 5]
      : [["ANONYMOUS"], ["FRIENDS"], ["PRIVATE"], [i % 8 === 3 ? "PUBLIC" : "FRIENDS"]][i % 4][0]);
    const trackName = (code) => data.tracks.find((t) => t.code === code).name.replace(/트랙$/, "");
    roadmaps.push({
      owner: loginId,
      title: `${trackName(tracks[0])}, ${trackName(tracks[1])} ${isAlumni ? "취업 로드맵" : "계획"}`,
      tracks, job, visibility, showName: visibility === "PUBLIC", isRepresentative: true, items,
      milestones: extra?.milestones ?? [[1, "EMPLOYMENT", `${job} 취업`], ...(rnd() < 0.5 ? [[2, "CERTIFICATE", certificateOf(job)]] : [])],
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
  };

  for (let i = 0; i < 50; i++) makePerson(i);

  // 로드맵 넣는 순서를 섞어 최신순 목록에서 학년, 학부, 공개 범위가 규칙적으로 반복되지 않게 함
  shuffle(roadmaps);

  // 졸업생 진로 보충 40명(트랙마다 4명, 1트랙 직무 3명 + 대체 직무 1명). 새 시드라 기본 50명은 그대로
  rnd = random(20261226);
  trackRnd = random(20261227);
  liberalRnd = random(20261228);
  const baseRoadmaps = roadmaps.length;
  const trackCodes = Object.keys(JOB_BY_TRACK);
  // 가중치를 반영해 겹치지 않게 n개 고름(자주 고르는 마일스톤이 여러 사람에게 반복되게)
  const weightedPick = (list, n) => {
    const pool = [...list];
    const chosen = [];
    while (chosen.length < n && pool.length > 0) {
      let r = rnd() * pool.reduce((sum, m) => sum + m[3], 0);
      const index = pool.findIndex((m) => (r -= m[3]) < 0);
      chosen.push(pool.splice(index < 0 ? 0 : index, 1)[0]);
    }
    return chosen.sort((a, b) => a[0] - b[0]);
  };
  for (let k = 0; k < SUPPLEMENT_PER_TRACK * trackCodes.length; k++) {
    const primary = trackCodes[k % trackCodes.length];
    const department = data.tracks.find((t) => t.code === primary).department;
    const [job] = Math.floor(k / trackCodes.length) === SUPPLEMENT_PER_TRACK - 1 ? ALT_JOB_BY_TRACK[primary] : JOB_BY_TRACK[primary];
    const candidates = [...(MILESTONES_BY_JOB[job] ?? []), ...COMMON_MILESTONES];
    const picked = weightedPick(candidates, 1 + Math.floor(rnd() * 3)).map(([year, kind, title]) => [year, kind, title]);
    const own = tracksOf(department).filter((t) => t !== primary);
    const other = data.tracks.filter((t) => t.department !== department).map((t) => t.code);
    makePerson(50 + k, {
      loginId: `alumni-${String(k + 1).padStart(3, "0")}`,
      department,
      admissionYear: 2019 + (k % 4),
      displayName: SURNAMES[(k * 3) % 10] + NAME_FIRST[(k + 5) % 10] + NAME_SECOND[(k * 7 + 2) % 10],
      job,
      // 선배 마일스톤 추천은 전체·익명 공개 로드맵만 집계하므로, 대표 직무 졸업생 3명은 공개(전체 1, 익명 2), 대체 직무 1명은 친구 공개
      visibility: Math.floor(k / trackCodes.length) === SUPPLEMENT_PER_TRACK - 1 ? "FRIENDS" : k < trackCodes.length ? "PUBLIC" : "ANONYMOUS",
      chooseTracks: () => [primary, own.length > 0 && trackRnd() < 0.55 ? pick(own, trackRnd) : pick(other, trackRnd)],
      milestones: [[1, "EMPLOYMENT", `${job} 취업`], ...picked],
    });
  }
  // 보충분 로드맵도 섞어서 기본 50명 로드맵 뒤에 붙임
  const supplement = roadmaps.splice(baseRoadmaps);
  roadmaps.push(...shuffle(supplement));

  // 졸업생 절반 정도에 3~5년 차 목표 추가. 새 시드라 위에서 만든 계정, 성적, 1~2년 차 목표는 그대로
  rnd = random(20262799);
  const alumniIds = new Set(accounts.filter((a) => a.role === "ALUMNI").map((a) => a.loginId));
  for (const r of roadmaps.filter((x) => alumniIds.has(x.owner))) {
    const pickGoal = (year) => weightedPick(LATER_GOALS_BY_JOB[r.job].filter((g) => g[0] === year), 1).map(([y, kind, title]) => [y, kind, title]);
    // 2년 차에 대학원에 진학하면 다음 해 이직 대신 직무 목표
    const jobChange = r.milestones.findIndex(([year, kind]) => year === 3 && kind === "JOB_CHANGE");
    if (jobChange >= 0 && r.milestones.some(([, kind]) => kind === "GRAD_SCHOOL")) r.milestones.splice(jobChange, 1, ...pickGoal(3));
    r.recommendationNote = RECOMMENDATION_NOTES[r.owner] ?? null;
    // 추천 로드맵은 5년 계획의 본보기라 항상 채움
    if (!r.recommendationNote && rnd() >= 0.5) continue;
    if (!r.milestones.some(([year]) => year === 3) && (rnd() < 0.6 || r.recommendationNote)) r.milestones.push(...pickGoal(3));
    const until = r.recommendationNote ? 1 : rnd();
    if (until >= 0.2) r.milestones.push(...pickGoal(4));
    if (until < 0.2 || until >= 0.4) r.milestones.push(...pickGoal(5));
  }
  return { accounts, records, points, roadmaps };
}
