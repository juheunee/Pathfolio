// 관리자 집계를 CSV, Excel 파일 내용으로 변환. 집계값과 조회 조건만 담고 개인을 알아볼 수 있는 값은 받지 않음
import writeExcelFile from "write-excel-file/node";

const GRADES = { 1: "1학년", 2: "2학년", 3: "3학년", 4: "4학년", ALUMNI: "졸업생" };
const VISIBILITY = { PUBLIC: "전체 공개", ANONYMOUS: "익명 공개", FRIENDS: "친구 공개", PRIVATE: "비공개" };

// 서버 시간대와 관계없이 한국 날짜(YYYY-MM-DD)
const dateRow = () => ["기준일", new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date())];
const gradeRow = (gradeLevel) => ["학년", GRADES[gradeLevel] ?? "전체"];
const conditionRows = ({ departmentName, gradeLevel }) => [dateRow(), ["학부", departmentName ?? "전체"], gradeRow(gradeLevel)];
const usageConditionRows = ({ days, gradeLevel }) => [dateRow(), ["기간", `최근 ${days}일`], gradeRow(gradeLevel)];
const summaryRows = (a) => [
  ["대상 계정", a.accountCount],
  ["로드맵을 만든 계정", a.ownerCount],
  ["전체 로드맵", a.roadmapCount],
  ["대표 로드맵", a.representativeCount],
];
const combinationRows = ({ combinations: c }) => [["같은 학부 조합", c.sameDepartment], ["다른 학부 조합", c.differentDepartment]];
const visibilityRows = (a) => Object.entries(VISIBILITY).map(([key, label]) => [label, a.visibility[key]]);
const SAMPLE_ROW = ["시연용 가상 데이터", "포함"];

const csvCell = (value) => (/[",\r\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : value);

const section = (name, rows) => rows.map(([label, value]) => [name, label, "", value]);
// Excel 이 한글을 UTF-8 로 읽도록 맨 앞에 BOM 추가
const toCsv = (rows) => "\uFEFF" + [["구분", "항목", "세부", "값"], ...rows].map((row) => row.map(csvCell).join(",") + "\r\n").join("");

// 표 하나에 모든 집계를 담음
export function analyticsCsv(analytics, condition) {
  return toCsv([
    ...section("조건", conditionRows(condition)),
    ...(analytics.isSample ? section("안내", [SAMPLE_ROW]) : []),
    ...section("요약", summaryRows(analytics)),
    ...analytics.tracks.flatMap((t) => [["트랙별", t.name, "1트랙", t.primaryCount], ["트랙별", t.name, "2트랙", t.secondaryCount]]),
    ...section("트랙 조합", combinationRows(analytics)),
    ...section("공개 범위", visibilityRows(analytics)),
  ]);
}

const header = (labels) => labels.map((value) => ({ value, fontWeight: "bold", backgroundColor: "#E8EEF7" }));

// 요약, 트랙별, 조합과 공개 범위를 시트로 나눈 xlsx 파일
export function analyticsXlsx(analytics, condition) {
  const share = (count) => ({ value: analytics.roadmapCount ? count / analytics.roadmapCount : 0, format: "0%" });
  const withShare = (rows) => rows.map(([label, count]) => [label, count, share(count)]);
  return writeExcelFile([
    {
      sheet: "요약",
      columns: [{ width: 24 }, { width: 24 }],
      data: [
        header(["조건", "내용"]),
        ...conditionRows(condition).map(([label, value]) => [label, { value, align: "right" }]),
        ...(analytics.isSample ? [[SAMPLE_ROW[0], { value: SAMPLE_ROW[1], align: "right" }]] : []),
        [],
        header(["항목", "값"]),
        ...summaryRows(analytics),
      ],
    },
    {
      sheet: "트랙별",
      stickyRowsCount: 1,
      columns: [{ width: 32 }, { width: 24 }, { width: 10 }, { width: 10 }, { width: 10 }],
      data: [
        header(["트랙", "학부", "1트랙", "2트랙", "합계"]),
        ...analytics.tracks.map((t) => [t.name, t.departmentName, t.primaryCount, t.secondaryCount, t.primaryCount + t.secondaryCount]),
      ],
    },
    {
      sheet: "조합과 공개 범위",
      columns: [{ width: 24 }, { width: 12 }, { width: 12 }],
      data: [
        header(["트랙 조합", "로드맵 수", "비율"]),
        ...withShare(combinationRows(analytics)),
        [],
        header(["공개 범위", "로드맵 수", "비율"]),
        ...withShare(visibilityRows(analytics)),
      ],
    },
  ]).toBuffer();
}

// 이용 현황의 표 3개: 화면별, 날짜별, 시간대별 횟수
const usageTables = (usage) => [
  ["화면별", "화면", usage.screens.map((s) => [s.name, s.count])],
  ["날짜별", "날짜", usage.daily.map((d) => [d.date, d.count])],
  ["시간대별", "시간대", usage.hourly.map((h) => [`${h.hour}시`, h.count])],
];

export function usageCsv(usage, condition) {
  return toCsv([
    ...section("조건", usageConditionRows(condition)),
    ...section("요약", [["전체 이용 횟수", usage.totalCount]]),
    ...usageTables(usage).flatMap(([name, , rows]) => section(name, rows)),
  ]);
}

export function usageXlsx(usage, condition) {
  return writeExcelFile([
    {
      sheet: "요약",
      columns: [{ width: 24 }, { width: 24 }],
      data: [
        header(["조건", "내용"]),
        ...usageConditionRows(condition).map(([label, value]) => [label, { value, align: "right" }]),
        [],
        header(["항목", "값"]),
        ["전체 이용 횟수", usage.totalCount],
      ],
    },
    ...usageTables(usage).map(([sheet, label, rows]) => ({
      sheet,
      stickyRowsCount: 1,
      columns: [{ width: 24 }, { width: 12 }],
      data: [header([label, "이용 횟수"]), ...rows],
    })),
  ]).toBuffer();
}
