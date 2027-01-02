// 시연용 데이터 적재: 기존 행을 모두 지우고 다시 넣음(여러 번 실행해도 같은 결과). 한 트랜잭션이라 중간에 실패하면 기존 데이터 유지
// --if-changed: 마지막으로 넣은 시드와 파일 내용이 같으면 건너뜀(배포 서버의 시작 명령용)
// - 학부, 트랙, 과목, 트랙별 인정 규칙, 선수과목, 비교과: db/data/academic-data.json
// - 졸업 요건, 시연 계정 4개, 계정별 이수 내역, 직무, 공개·가져오기 시연용 로드맵과 친구 관계(가상): 이 파일
// - 가상 학생·졸업생 90명(로그인 불가, 공개 목록·집계 시연용): db/dummy-students.js
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import oracledb from "oracledb";
import { loadAcademicData } from "./academic-data.js";
import { seedCommunity } from "./community-sample.js";
import { seedTimetables } from "./timetable-sample.js";
import { ALT_JOB_BY_TRACK, buildDummyStudents, JOB_BY_TRACK } from "./dummy-students.js";

// 학부가 속한 단과대학(학업이수가이드 2026-2, 13쪽)
const COLLEGE_BY_DEPARTMENT = {
  컴퓨터공학부: "IT공과대학",
  기계전자공학부: "IT공과대학",
  ICT디자인학부: "디자인대학",
  사회과학부: "미래융합사회과학대학",
};

// 자식 테이블부터 삭제하는 순서
const TABLES = [
  "timetable_enrollments", "timetables", "section_times", "course_sections",
  "community_reports", "community_hides", "community_post_courses", "community_comments", "community_posts",
  "academic_events", "friendships", "roadmap_import_events", "milestones", "roadmap_items", "roadmap_terms", "roadmaps",
  "semester_reflections", "extracurricular_records", "academic_records", "accounts", "jobs", "academic_programs",
  "extracurricular_programs", "extracurricular_categories", "graduation_requirements",
  "course_prerequisites", "track_course_rules", "course_offered_terms", "courses", "tracks", "departments",
];

const GUIDE = "2026학년도 2학기 학업이수가이드";

if (!process.env.DEMO_PASSWORD) {
  console.error("server/.env 에 DEMO_PASSWORD 가 없습니다.");
  process.exit(1);
}
const data = loadAcademicData(); // 형식 오류면 DB 변경 전에 중단
const dummy = buildDummyStudents(data);

const conn = await oracledb.getConnection({
  user: process.env.ORACLE_USER,
  password: process.env.ORACLE_PASSWORD,
  connectString: process.env.ORACLE_CONNECT_STRING,
});

// 시드 내용의 지문: 이 폴더의 .js, .json 전체(시드에 쓰지 않는 두 파일 제외). 줄바꿈은 운영체제마다 달라 통일
const dir = new URL("./", import.meta.url);
const seedHash = createHash("sha256");
for (const file of readdirSync(dir, { recursive: true }).sort()) {
  if (!/\.(js|json)$/.test(file) || ["migrate.js", "community-fixture.js"].includes(file)) continue;
  seedHash.update(readFileSync(new URL(file.replaceAll("\\", "/"), dir), "utf8").replaceAll("\r\n", "\n"));
}
const seedName = `seed:${seedHash.digest("hex")}`;

if (process.argv.includes("--if-changed")) {
  const { rows } = await conn.execute("SELECT name FROM schema_migrations WHERE name = :name", [seedName]);
  if (rows.length) {
    console.log("시드 변경 없음: 기존 데이터 유지");
    await conn.close();
    process.exit(0);
  }
}

// INSERT 후 새 id 반환
async function insert(table, row) {
  const cols = Object.keys(row);
  const sql = `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => `:${c}`).join(", ")}) RETURNING id INTO :newId`;
  const result = await conn.execute(sql, { ...row, newId: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
  return result.outBinds.newId[0];
}

// 칸이 같은 여러 행을 한 번에 INSERT(행마다 통신하면 멀리 있는 배포 DB 에서 몇 분이 걸림)
async function insertMany(table, rows) {
  const cols = Object.keys(rows[0]);
  await conn.executeMany(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => `:${c}`).join(", ")})`, rows);
}

try {
  // 최초 시드만 상호 공유 예시를 만든다. 재적재 시 철회·삭제·재등록한 관계를 새 동의로 간주하지 않는다.
  const [previous] = (await conn.execute(`
    SELECT f.requester_timetable_term AS "enrolled", f.addressee_timetable_term AS "freshman"
      FROM accounts a
      LEFT JOIN accounts b ON b.login_id = 'demo-freshman' AND b.is_sample = TRUE
      LEFT JOIN friendships f ON f.requester_id = a.id AND f.addressee_id = b.id AND f.status = 'ACCEPTED'
     WHERE a.login_id = 'demo-enrolled' AND a.is_sample = TRUE`)).rows;

  // 0) 기존 행 삭제. 번호(id)를 되돌리는 ALTER TABLE 은 삭제까지 자동 커밋하므로 쓰지 않음
  for (const table of TABLES) {
    await conn.execute(`DELETE FROM ${table}`);
  }

  // 1) 학부
  const department = {};
  for (const name of new Set(data.tracks.map((t) => t.department))) {
    const collegeName = COLLEGE_BY_DEPARTMENT[name];
    if (!collegeName) throw new Error(`단과대학을 모르는 학부: ${name} (seed.js 의 COLLEGE_BY_DEPARTMENT 에 추가 필요)`);
    department[name] = await insert("departments", { college_name: collegeName, name, source_note: `${GUIDE} 13쪽` });
  }

  // 2) 트랙
  const track = {};
  for (const t of data.tracks) {
    track[t.code] = await insert("tracks", {
      code: t.code,
      department_id: department[t.department],
      name: t.name,
      is_sample: t.isSample,
      education_goal: t.educationGoal ?? null,
      source_note: t.sourceUrl ?? `${GUIDE} 13쪽`,
    });
  }

  // 3) 교과목
  await insertMany("courses", data.courses.map((c) => ({
    code: c.code,
    name: c.name,
    credits: c.credits,
    liberal_category: c.liberalCategory ?? null,
    liberal_area: c.liberalArea ?? null,
    is_sample: c.isSample,
    source_note: c.sourceUrl ?? null,
  })));
  const { rows: courseRows } = await conn.execute(`SELECT id AS "id", code AS "code", credits AS "credits" FROM courses`);
  const course = Object.fromEntries(courseRows.map((c) => [c.code, c]));
  // 개설 학기(연도 생략 시 해마다 같은 패턴)
  await insertMany("course_offered_terms", data.courses.flatMap((c) => c.offeredTerms.map((o) => ({
    course_id: course[c.code].id,
    term_code: o.termCode,
    academic_year: o.academicYear ?? null,
    is_sample: o.isSample,
    source_note: o.note ?? null,
  }))));

  // 4) 선수과목
  for (const p of data.prerequisites) {
    await conn.execute(
      "INSERT INTO course_prerequisites (course_id, prerequisite_course_id) VALUES (:c, :p)",
      { c: course[p.course].id, p: course[p.prerequisite].id },
    );
  }

  // 5) 트랙별 인정 규칙(연도 생략 시 source.catalogYear 적용)
  await insertMany("track_course_rules", data.rules.map((r) => ({
    track_id: track[r.track],
    course_id: course[r.course].id,
    recognition_category: r.category,
    catalog_year: r.catalogYear ?? data.source.catalogYear,
    recommended_year: r.recommendedYear ?? null,
    recommended_term_code: r.recommendedSemester == null ? null : String(r.recommendedSemester),
    source_note: [r.sourceUrl, r.note].filter(Boolean).join(" ") || null,
  })));

  // 6) 졸업 요건(융합전공Ⅰ): 입학년도 구간별 [시작, 끝(null 이면 이후 전부), 출처 쪽수, 요건]
  //    공통: 졸업 130학점·비교과 800포인트(16학번 이후, 14쪽), 전공 78 = 트랙 39 × 2, 자유선택 21(17학번 이후, 25쪽)
  //    교양만 학번마다 다름: 24학번 이후 31(15쪽), 19~23학번 28(17쪽), 17~18학번 22(19쪽)
  //    19~23학번 교양필수(8~10)·선택필수교양(7~9)은 고른 과목에 따라 학점이 달라 학점 요건은 두지 않고 영역 수만 둠
  //    17~18학번은 선택필수교양 배분이수 요건이 없음
  const COMMON = [
    ["CREDITS", "TOTAL", 130],
    ["CREDITS", "MAJOR", 78],
    ["CREDITS", "GENERAL_ELECTIVE", 21],
    ["POINTS", "EXTRACURRICULAR", 800],
  ];
  const requirementSets = [
    [2024, null, "14·15·25쪽", [
      ...COMMON,
      ["CREDITS", "LIBERAL", 31],
      ["CREDITS", "LIBERAL_REQUIRED", 13],
      ["CREDITS", "LIBERAL_DISTRIBUTION", 15],
      ["MIN_AREAS", "LIBERAL_DISTRIBUTION", 4],
      ["CREDITS", "LIBERAL_GENERAL", 3],
    ]],
    [2019, 2023, "14·17·25쪽", [
      ...COMMON,
      ["CREDITS", "LIBERAL", 28],
      ["MIN_AREAS", "LIBERAL_DISTRIBUTION", 3],
    ]],
    [2017, 2018, "14·19·25쪽", [
      ...COMMON,
      ["CREDITS", "LIBERAL", 22],
      ["CREDITS", "LIBERAL_REQUIRED", 16],
    ]],
  ];
  // 트랙별 39학점(전기 3, 전필 15, 전선 21)은 17학번 이후 공통(25쪽)
  const trackRequirements = [
    ["TRACK_CREDITS", "TOTAL", 39],
    ["TRACK_CREDITS", "MAJOR_BASIC", 3],
    ["TRACK_CREDITS", "MAJOR_REQUIRED", 15],
    ["TRACK_CREDITS", "MAJOR_ELECTIVE", 21],
  ];
  const requirements = [
    ...requirementSets.flatMap(([from, to, pages, rows]) => rows.map((r) => [from, to, `${GUIDE} ${pages}`, ...r])),
    ...trackRequirements.map((r) => [2017, null, `${GUIDE} 25쪽`, ...r]),
  ];
  for (const [from, to, sourceNote, requirementType, targetKey, value] of requirements) {
    await insert("graduation_requirements", {
      admission_year_from: from,
      admission_year_to: to,
      curriculum_type: "융합전공Ⅰ",
      requirement_type: requirementType,
      target_key: targetKey,
      required_value: value,
      source_note: sourceNote,
    });
  }

  // 7) 비교과 카테고리, 프로그램
  const program = {};
  for (const c of data.extracurricular) {
    const categoryId = await insert("extracurricular_categories", {
      name: c.category,
      is_sample: c.isSample,
      source_note: c.sourceNote ?? null,
    });
    for (const p of c.programs) {
      const id = await insert("extracurricular_programs", {
        category_id: categoryId,
        name: p.title,
        points: p.points,
        offered_term: p.offeredTerm,
        is_sample: p.isSample,
        source_note: p.sourceUrl ?? null,
      });
      program[p.title] = { id, categoryId, points: p.points };
    }
  }

  // 7-1) 학사제도(로드맵 '학사제도' 카드 대상). 학업이수가이드에서 옮긴 공식 제도라 is_sample 은 데이터 값 그대로
  for (const p of data.academicPrograms) {
    await insert("academic_programs", {
      name: p.name,
      program_type: p.type,
      description: p.description ?? null,
      is_sample: p.isSample,
      source_note: p.sourceNote ?? null,
    });
  }

  // 8) 시연 계정 4개. 비밀번호는 .env 의 DEMO_PASSWORD 를 해시해 저장, 학년 정보는 2026학년도 2학기 기준
  //    트랙은 2학년 진학 때 고르므로 신입생 계정은 트랙 없음
  const passwordHash = await bcrypt.hash(process.env.DEMO_PASSWORD, 10);
  const cse = department["컴퓨터공학부"];
  const accounts = [
    { login_id: "demo-freshman", role: "STUDENT", display_name: "가상 신입생", admission_year: 2026, grade_level: 1, current_term_code: "2", department_id: cse },
    { login_id: "demo-enrolled", role: "STUDENT", display_name: "가상 재학생", admission_year: 2024, grade_level: 3, current_term_code: "2", department_id: cse, actual_primary_track_id: track.MOBILE, actual_secondary_track_id: track.WEB },
    { login_id: "demo-alumni", role: "ALUMNI", display_name: "가상 졸업생", admission_year: 2022, department_id: cse, actual_primary_track_id: track.MOBILE, actual_secondary_track_id: track.WEB },
    { login_id: "demo-admin", role: "ADMIN", display_name: "관리자" },
  ];
  const account = {};
  for (const a of accounts) {
    account[a.login_id] = await insert("accounts", {
      ...a,
      password_hash: passwordHash,
      email: `${a.login_id}@example.com`,
      is_sample: true,
    });
  }
  // 가상 90명은 아무도 모르는 무작위 비밀번호라 로그인 불가(공개 목록 노출을 위해 ACTIVE 유지)
  const dummyHash = await bcrypt.hash(randomUUID(), 10);
  for (const a of dummy.accounts) {
    account[a.loginId] = await insert("accounts", {
      login_id: a.loginId,
      password_hash: dummyHash,
      role: a.role,
      display_name: a.displayName,
      email: `${a.loginId}@example.com`,
      department_id: department[a.department],
      admission_year: a.admissionYear,
      grade_level: a.gradeLevel,
      current_term_code: a.currentTermCode,
      actual_primary_track_id: a.primaryTrack ? track[a.primaryTrack] : null,
      actual_secondary_track_id: a.secondaryTrack ? track[a.secondaryTrack] : null,
      career_title: a.careerTitle,
      is_sample: true,
    });
  }

  // 9) 이수 내역(가상). 시연 계정은 { 계정: { "연도-학기": [과목, 성적, 인정 트랙(전공만)] } }
  //    2024-1 부터는 수강신청 책자에 그 학기 개설이 확인된 과목만, 그 전 학기는 책자가 없어 예시로 배치. 학기당 18학점 이하
  //    한 과목은 두 트랙 중 한 곳에만 인정. V020004 는 두 트랙 모두 전공선택이지만 웹공학으로 인정받은 예
  //    2026-2 는 성적이 null 인 수강 중 과목이며 timetable-sample.js 의 시간표와 같은 과목
  const transcripts = {
    "demo-freshman": {
      "2026-1": [["REQ0311", "A0"]],
      "2026-2": [["GEN0736", null], ["GEN0738", null], ["GEN0924", null]],
    },
    // 3학년 1학기까지 85학점(모바일 27, 웹공학 24, 교양 31, 일반선택 3). V020010 은 재수강 시연용 C+
    "demo-enrolled": {
      "2024-1": [["CTE0001", "A0", "MOBILE"], ["GEN0926", "A0"], ["REQ0311", "A0"], ["GEN0940", "B0"], ["GEN0695", "B+"], ["GEN0649", "A+"]],
      "2024-2": [["CTE0002", "B+", "WEB"], ["GEN0925", "B+"], ["REQ0421", "B0"], ["GEN0924", "A0"], ["GEN0740", "B+"], ["GEN0727", "A0"]],
      "2025-1": [["V020004", "A+", "WEB"], ["V020001", "B+", "MOBILE"], ["V020002", "B0", "MOBILE"], ["V020003", "B+", "WEB"], ["V020006", "B0", "WEB"], ["GEN0627", "A0"]],
      "2025-2": [["V020010", "C+", "MOBILE"], ["V024003", "B0", "WEB"], ["V021003", "A0", "MOBILE"], ["V020007", "B+", "MOBILE"], ["V020011", "A0", "WEB"], ["R010063", "B+"]],
      "2026-1": [["V021004", "A0", "MOBILE"], ["V024004", "B+", "WEB"], ["V020012", "A0", "WEB"], ["V020014", "B0", "MOBILE"], ["V020013", "B+", "MOBILE"]],
      "2026-2": [["V024005", null, "WEB"], ["V021006", null, "MOBILE"], ["V020017", null, "WEB"], ["V020019", null, "WEB"], ["GEN0736", null], ["GEN0738", null]],
    },
    // 졸업 요건을 모두 채운 133학점(모바일 45, 웹공학 39, 교양 37, 일반선택 12). 사고와 표현, AI와 SW 기초는 2024학년도 신규 과목(가이드 17쪽)
    "demo-alumni": {
      "2022-1": [["CTE0001", "A0", "MOBILE"], ["REQ0311", "A0"], ["GEN0940", "B+"], ["GEN0651", "A0"], ["GEN0830", "B+"], ["CTA0014", "B0"]],
      "2022-2": [["CTE0002", "B+", "WEB"], ["REQ0421", "B+"], ["GEN0740", "B+"], ["GEN0726", "A0"], ["GEN0817", "A0"], ["GEN0908", "B0"]],
      "2023-1": [["V020004", "A+", "WEB"], ["V020001", "A0", "MOBILE"], ["V020002", "B+", "MOBILE"], ["V020003", "B0", "WEB"], ["V020006", "C0", "WEB"], ["R010061", "B+"]],
      "2023-2": [["V020010", "C+", "MOBILE"], ["V024003", "B0", "WEB"], ["V021003", "A0", "MOBILE"], ["V020007", "A0", "MOBILE"], ["V020008", "B+", "WEB"], ["V020011", "A+", "WEB"]],
      "2024-1": [["V021004", "A+", "MOBILE"], ["V024004", "B+", "WEB"], ["V020012", "A0", "WEB"], ["V020013", "B+", "MOBILE"], ["V020014", "B0", "MOBILE"], ["GEN0925", "B+"]],
      "2024-2": [["V021006", "A0", "MOBILE"], ["V024005", "B+", "WEB"], ["V020017", "B0", "WEB"], ["V020018", "A0", "MOBILE"], ["GEN0926", "A+"]],
      "2025-1": [["V021005", "A0", "MOBILE"], ["V021008", "A+", "MOBILE"], ["V024006", "B+", "WEB"], ["V020020", "B0", "MOBILE"], ["R010056", "A0"]],
      "2025-2": [["V021009", "A+", "MOBILE"], ["V024009", "A0", "WEB"], ["GEN0756", "A0"], ["GEN0668", "A+"], ["R010059", "B+"]],
    },
  };
  // 성적표 이수구분: 전공은 인정 트랙의 규칙, 교양은 과목의 교양 구분, 둘 다 아니면 일반선택
  const recordCategory = (code, trackCode) => {
    if (!trackCode) return data.courses.find((c) => c.code === code).liberalCategory ?? "GENERAL_ELECTIVE";
    return data.rules.find((r) => r.track === trackCode && r.course === code).category;
  };
  const records = [
    ["demo-freshman", "CTE0001", 2026, "1", "B+", "MAJOR_BASIC", null], // 트랙 선택 전 이수 [확인 필요]
    ["demo-freshman", "CTE0002", 2026, "2", null, "MAJOR_BASIC", null],
    ...Object.entries(transcripts).flatMap(([loginId, terms]) =>
      Object.entries(terms).flatMap(([term, courses]) => {
        const [year, termCode] = term.split("-");
        return courses.map(([code, grade, trackCode]) => [loginId, code, Number(year), termCode, grade, recordCategory(code, trackCode), trackCode]);
      })),
    ...dummy.records,
  ];
  await insertMany("academic_records", records.map(([loginId, code, takenYear, termCode, grade, category, trackCode]) => ({
    account_id: account[loginId],
    course_id: course[code].id,
    taken_year: takenYear,
    term_code: termCode,
    grade_letter: grade,
    earned_credits: course[code].credits,
    record_category: category,
    recognized_track_id: trackCode ? track[trackCode] : null,
    is_sample: true,
  })));

  // 10) 희망 직무(가상)
  const job = {};
  for (const [name, category] of [...Object.values(JOB_BY_TRACK), ...Object.values(ALT_JOB_BY_TRACK)]) {
    job[name] ??= await insert("jobs", { name, category, is_sample: true });
  }

  // 11) 공개, 가져오기 시연용 로드맵(가상): 졸업생 PUBLIC(이름 공개), 재학생 ANONYMOUS, 재학생 FRIENDS
  //     카드는 [학년, 학기, 과목 코드] 또는 [학년, 학기, null, 교외활동 제목], 마일스톤은 [졸업 후 연차, 종류, 제목, 메모(생략 가능)]
  //     재학생은 대표 로드맵이 졸업 요건을 모두 채우는 계획, 비교용 로드맵은 아직 부족한 계획
  const takenItems = (loginId, admissionYear) =>
    records.filter((r) => r[0] === loginId).map(([, code, year, termCode]) => [year - admissionYear + 1, termCode, code]);
  const demoRoadmaps = [
    {
      owner: "demo-alumni", title: "모바일 앱 개발자 취업 로드맵", tracks: ["MOBILE", "WEB"], job: "모바일 앱 개발자",
      visibility: "PUBLIC", showName: true, isRepresentative: true,
      items: [...takenItems("demo-alumni", 2022), [3, "1", null, "앱 개발 동아리 활동"], [4, "2", null, "모바일 앱 공모전 출품"]],
      milestones: [
        [1, "EMPLOYMENT", "모바일 앱 개발자 취업", "안드로이드 앱을 직접 운영하는 회사 위주로 지원"],
        [2, "CERTIFICATE", "정보처리기사", "상반기 필기, 하반기 실기 응시"],
        [3, "OTHER", "개인 앱 스토어 출시", "공모전에 냈던 앱을 다듬어 출시"],
        [4, "JOB_CHANGE", "모바일 서비스 기업 이직", "출시한 앱과 실무 경험을 포트폴리오로 정리"],
        [5, "OTHER", "모바일 개발 파트 리드", "일정 관리와 코드 리뷰까지 맡기"],
      ],
    },
    {
      owner: "demo-enrolled", title: "웹 백엔드 준비 계획", tracks: ["WEB", "MOBILE"], job: "웹 백엔드 개발자",
      visibility: "ANONYMOUS", showName: false, isRepresentative: true,
      items: [...takenItems("demo-enrolled", 2024),
        ...["V024006", "V024008", "V021005", "V020020", "V022005"].map((code) => [4, "1", code]),
        ...["V024009", "V021009", "V022009", "V022004"].map((code) => [4, "2", code]),
        [4, "1", null, "백엔드 인턴십 지원"]],
      milestones: [
        [1, "EMPLOYMENT", "웹 백엔드 개발자 취업", "인턴십 경험을 살려 지원"],
        [2, "OTHER", "사내 API 성능 개선 프로젝트 참여"],
        [3, "OTHER", "오픈소스 프로젝트 기여", "실무에서 쓰는 라이브러리부터 시작"],
        [4, "JOB_CHANGE", "클라우드 기반 서비스 기업 이직"],
        [5, "OTHER", "백엔드 개발 파트 리드"],
      ],
    },
    {
      owner: "demo-enrolled", title: "모바일, 웹 기본 계획", tracks: ["MOBILE", "WEB"], job: null,
      visibility: "FRIENDS", showName: false, isRepresentative: false,
      items: [[2, "1", "V020004"], [3, "2", "V021006"]],
      milestones: [],
    },
  ];
  // 가상 90명 로드맵을 먼저 넣어 시연 로드맵이 최신순 목록 맨 앞에 오게 함
  const allRoadmaps = [...dummy.roadmaps, ...demoRoadmaps];
  const roadmapIds = [];
  for (const r of allRoadmaps) {
    // 관리자 화면과 같은 조건: 전체 공개, 익명 공개만 추천
    if (r.recommendationNote && !["PUBLIC", "ANONYMOUS"].includes(r.visibility)) throw new Error(`공개하지 않은 로드맵은 추천할 수 없음: ${r.owner}`);
    roadmapIds.push(await insert("roadmaps", {
      owner_id: account[r.owner],
      title: r.title,
      primary_track_id: track[r.tracks[0]],
      secondary_track_id: track[r.tracks[1]],
      job_id: r.job ? job[r.job] : null,
      is_representative: r.isRepresentative,
      visibility: r.visibility,
      show_name: r.showName,
      is_recommended: Boolean(r.recommendationNote),
      recommendation_note: r.recommendationNote ?? null,
    }));
  }
  await insertMany("roadmap_terms", roadmapIds.flatMap((roadmapId) =>
    [1, 2, 3, 4].flatMap((planYear) => ["1", "2"].map((termCode) => ({ roadmap_id: roadmapId, plan_year: planYear, term_code: termCode })))));
  const { rows: termRows } = await conn.execute(
    `SELECT id AS "id", roadmap_id AS "roadmapId", plan_year AS "planYear", term_code AS "termCode" FROM roadmap_terms`,
  );
  const termId = Object.fromEntries(termRows.map((t) => [`${t.roadmapId}-${t.planYear}-${t.termCode}`, t.id]));
  await insertMany("roadmap_items", allRoadmaps.flatMap((r, n) => r.items.map(([planYear, termCode, code, customTitle], i) => ({
    roadmap_id: roadmapIds[n],
    term_id: termId[`${roadmapIds[n]}-${planYear}-${termCode}`],
    kind: code ? "COURSE" : "EXTERNAL",
    course_id: code ? course[code].id : null,
    custom_title: code ? null : customTitle,
    sort_order: i,
  }))));
  await insertMany("milestones", allRoadmaps.flatMap((r, n) => r.milestones.map(([year, kind, title, memo], i) => (
    { roadmap_id: roadmapIds[n], year_after_graduation: year, kind, title, memo: memo ?? null, sort_order: i }))));

  // 12) 가상 학생만 사용한다. 수락과 시간표 공유는 별개이며 대기 요청에는 동의를 넣지 않는다.
  const enrolled = account["demo-enrolled"];
  const term = "2026-2";
  await conn.execute(`
    INSERT INTO friendships (requester_id, addressee_id, status,
      requester_timetable_term, requester_timetable_at, addressee_timetable_term, addressee_timetable_at)
    VALUES (:enrolled, :freshman, 'ACCEPTED',
      :sent, CASE WHEN :sent IS NOT NULL THEN SYSTIMESTAMP END,
      :received, CASE WHEN :received IS NOT NULL THEN SYSTIMESTAMP END)`, {
    enrolled, freshman: account["demo-freshman"],
    sent: !previous || previous.enrolled === term ? term : null,
    received: !previous || previous.freshman === term ? term : null,
  });
  await insertMany("friendships", [
    { requester_id: account["sample-013"], addressee_id: enrolled, status: "PENDING" },
    { requester_id: enrolled, addressee_id: account["sample-019"], status: "PENDING" },
  ]);

  // 13) 비교과 활동(가상). 재학생은 학기당 200pt 상한과 이월(2024-2 의 합계 250pt), 두 계정 모두 800pt 달성
  //     { 계정: { "연도-학기": [프로그램 이름] } }, 포인트는 프로그램에 정한 값
  const activities = {
    "demo-enrolled": {
      "2024-1": ["진로 적성 검사와 해석 상담", "발표와 스피치 워크숍", "선후배 멘토링"],
      "2024-2": ["현직자 직무 특강", "직업 흥미 검사와 해석 상담", "독서 토론 소모임", "창업 아이디어 경진대회"],
      "2025-1": ["전공 학습 소모임", "산업 박람회 참관"],
      "2025-2": ["이력서, 자기소개서 작성 워크숍", "취업 진로 상담", "전공 자격증 대비반"],
      "2026-1": ["진로 설계 특강", "교내 아이디어 공모전"],
    },
    "demo-alumni": {
      "2022-1": ["선후배 멘토링", "학습법 컨설팅"],
      "2022-2": ["현직자 직무 특강", "지역 문화기관 체험", "독서 토론 소모임"],
      "2023-1": ["기업 현장 탐방"],
      "2023-2": ["영어 회화 클리닉", "학습 성과 발표대회"],
      "2024-1": ["진로 적성 검사와 해석 상담", "전공 학습 소모임"],
      "2024-2": ["연말 나눔 봉사"],
      "2025-1": ["진로 설계 특강", "팀 프로젝트 경진대회"],
      "2025-2": ["직업 흥미 검사와 해석 상담", "전공 자격증 대비반"],
    },
  };
  const pointRecords = [
    ...Object.entries(activities).flatMap(([loginId, terms]) =>
      Object.entries(terms).flatMap(([term, titles]) => {
        const [year, termCode] = term.split("-");
        return titles.map((title) => [loginId, title, Number(year), termCode, program[title].points]);
      })),
    ...dummy.points,
  ];
  await insertMany("extracurricular_records", pointRecords.map(([loginId, title, earnedYear, termCode, earnedPoints]) => ({
    account_id: account[loginId],
    program_id: program[title].id,
    category_id: program[title].categoryId,
    earned_points: earnedPoints,
    earned_year: earnedYear,
    term_code: termCode,
    is_sample: true,
  })));

  // 학사일정. 날짜는 2026-2 학업이수가이드 1~2쪽 달력, 졸업사정 일정은 2026-12-11 학사공지 기준
  // 1~2월의 트랙변경, 수강신청, 등록은 다음 학기 준비 일정이라 대상 학기를 2027-1로 둠
  const CALENDAR = `${GUIDE} 1~2쪽. 학교 사정에 따라 변동 가능`;
  const GRADUATION_NOTICE = "2026학년도 전기 졸업사정 절차 및 일정안내(2026-12-11 학사공지). 변동 가능";
  // [제목, 분류, 시작일, 종료일, 대상 학년, 대상 연도, 대상 학기, 설명, 출처, 대상 재학 학기 [시작, 끝](생략 가능)]
  const events = [
    ["트랙선택 신청", "TRACK_SELECTION", "2026-11-02", "2026-11-20", 1, 2026, "2", "2학년 진급 예정 학생 대상. 주말 제외", CALENDAR],
    ["겨울 계절학기 운영", "OTHER", "2026-12-21", "2027-01-12", null, 2026, "WINTER", null, CALENDAR],
    ["졸업인정 비교과포인트 마감", "EXTRACURRICULAR", "2027-01-10", "2027-01-10", 4, 2026, "2", "2027년 2월 졸업사정 대상자", GRADUATION_NOTICE],
    ["1, 2트랙 상호인정 전공과목 이수구분 변경신청", "OTHER", "2027-01-11", "2027-01-13", 4, 2026, "2",
      "2027년 2월 졸업사정 대상자. 11일 10시부터 13일 15시까지", GRADUATION_NOTICE],
    ["트랙변경 신청", "TRACK_SELECTION", "2027-01-18", "2027-01-22", null, 2027, "1", null, `${CALENDAR}. 대상 학기는 38쪽`, [3, 7]],
    ["2027-1학기 수강신청", "REGISTRATION", "2027-02-16", "2027-02-18", null, 2027, "1", "4학년, 3학년, 2학년 순서. 학년별 날짜는 학사공지 확인", CALENDAR],
    ["2027-1학기 수강신청 1차 정정", "REGISTRATION", "2027-02-19", "2027-02-19", null, 2027, "1", null, CALENDAR],
    ["2026학년도 전기 학위수여식", "OTHER", "2027-02-19", "2027-02-19", 4, 2026, "2", null, CALENDAR],
    ["2027-1학기 등록", "OTHER", "2027-02-19", "2027-02-25", null, 2027, "1", "주말 제외", CALENDAR],
  ];
  for (const [title, category, start, end, grade, year, termCode, description, note, semesters] of events) {
    await conn.execute(
      `INSERT INTO academic_events (title, category, start_date, end_date, target_grade, target_semester_from, target_semester_to, target_year, target_term_code, description, source_note, is_sample)
       VALUES (:title, :category, TO_DATE(:startDate, 'YYYY-MM-DD'), TO_DATE(:endDate, 'YYYY-MM-DD'), :grade, :semesterFrom, :semesterTo, :year, :termCode, :description, :note, FALSE)`,
      { title, category, startDate: start, endDate: end, grade, semesterFrom: semesters?.[0] ?? null, semesterTo: semesters?.[1] ?? null, year, termCode, description, note },
    );
  }

  await seedTimetables(conn);
  await seedCommunity({ conn, insert, insertMany, account, track, course, authors: dummy.accounts });
  // 넣은 시드의 지문 기록. 데이터와 함께 커밋해 실패한 시드가 넣은 것으로 남지 않게 함
  await conn.execute("DELETE FROM schema_migrations WHERE name LIKE 'seed:%'");
  await conn.execute("INSERT INTO schema_migrations (name) VALUES (:name)", [seedName]);
  await conn.commit();
  console.log(
    `시드 완료: 계정 ${accounts.length}개(가상 ${dummy.accounts.length}명 별도), 학부 ${Object.keys(department).length}개, 트랙 ${data.tracks.length}개, ` +
      `과목 ${data.courses.length}개, 인정 규칙 ${data.rules.length}개, 졸업 요건 ${requirements.length}줄, ` +
      `이수 내역 ${records.length}개, 비교과 활동 ${pointRecords.length}개, 비교과 프로그램 ${Object.keys(program).length}개, ` +
      `직무 ${Object.keys(job).length}개, 로드맵 ${allRoadmaps.length}개(시연 ${demoRoadmaps.length}개), 수락 친구 1쌍, 대기 요청 2건, 학사일정 ${events.length}개`,
  );
} catch (e) {
  await conn.rollback();
  console.error(e.message ?? e);
  process.exitCode = 1;
} finally {
  await conn.close();
}
