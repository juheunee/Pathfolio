// 학사일정 CSV 를 일정 값으로 변환. 값의 범위와 날짜 순서는 단건 등록과 같은 규칙(routes/academic-events.js)이 검사
import { parse } from "csv-parse/sync";
import { badRequest } from "./errors.js";

export const MAX_ROWS = 500;

const CATEGORIES = { 수강신청: "REGISTRATION", "트랙 선택": "TRACK_SELECTION", 비교과: "EXTRACURRICULAR", "기타 학사": "OTHER" };
const TERMS = { "1학기": "1", "2학기": "2", "여름 계절학기": "SUMMER", "겨울 계절학기": "WINTER", 상상더학기: "SANGSANG" };

const compact = (text) => text.replace(/\s/g, "");
const optional = (convert) => (text) => (text === "" ? null : convert(text));
// 표에 없는 이름은 그대로 두어 입력값 검사에서 걸리게 함. 띄어쓰기 차이는 허용
const code = (codes) => (text) => Object.entries(codes).find(([label]) => compact(label) === compact(text))?.[1] ?? text;
// Excel 이 바꿔 저장한 2027.2.16, 2027/2/16 도 2027-02-16 으로 통일
const date = (text) => text.replace(/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/, (_, y, m, d) => [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-"));
// "3~7" 의 앞(0)과 뒤(1). 숫자 하나면 그 학기만
const semester = (index) => optional((text) => {
  const parts = text.replaceAll("학기", "").split("~");
  return parts.length > 2 ? NaN : Number(parts[index] ?? parts[0]);
});
const SEMESTER_HELP = "3~7처럼 1~8 사이의 재학 학기로 입력하거나 비워 주세요.";

// CSV 칸 이름, 일정의 값 이름, 변환 방법, 잘못된 값의 안내
const COLUMNS = [
  ["제목", "title", (text) => text, "1~200자로 입력해 주세요."],
  ["분류", "category", code(CATEGORIES), `${Object.keys(CATEGORIES).join(", ")} 중 하나로 입력해 주세요.`],
  ["시작일", "startDate", date, "2027-02-16 형식의 실제 날짜로 입력해 주세요."],
  ["종료일", "endDate", date, "2027-02-16 형식의 실제 날짜로 입력해 주세요."],
  ["대상 학년", "targetGrade", optional((text) => Number(text.replace(/학년$/, ""))), "1~6 사이의 숫자로 입력하거나 비워 주세요."],
  ["대상 재학 학기", "targetSemesterFrom", semester(0), SEMESTER_HELP],
  ["대상 재학 학기", "targetSemesterTo", semester(1), SEMESTER_HELP],
  ["대상 연도", "targetYear", optional((text) => Number(text.replace(/년$/, ""))), "2000~2100 사이의 숫자로 입력하거나 비워 주세요."],
  ["대상 학기", "targetTermCode", optional(code(TERMS)), `${Object.keys(TERMS).join(", ")} 중 하나로 입력하거나 비워 주세요.`],
  ["설명", "description", optional((text) => text), "1000자까지 입력할 수 있습니다."],
  ["출처", "sourceNote", optional((text) => text), "1000자까지 입력할 수 있습니다."],
  ["시연용", "isSample", (text) => ({ "": false, X: false, O: true })[text.toUpperCase()] ?? text, "시연용 일정이면 O, 아니면 비워 주세요."],
];
const REQUIRED = ["제목", "분류", "시작일", "종료일"];

// 여러 칸을 함께 보는 규칙(날짜 순서, 대상 학기 짝)은 규칙 자체의 안내를 사용
export function rowError(issue) {
  if (issue.code === "custom") return issue.message;
  const [label, , , message] = COLUMNS.find(([, field]) => field === issue.path[0]);
  return `${label}: ${message}`;
}

// UTF-8 이 아니면 한글 Excel 의 기본 CSV 저장 형식(CP949)으로 읽음
function decode(bytes) {
  for (const encoding of ["utf-8", "euc-kr"]) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      // 다음 인코딩으로 다시 시도
    }
  }
  throw badRequest("CSV 파일을 읽을 수 없습니다. Excel 에서 CSV 형식으로 저장한 파일인지 확인해 주세요.");
}

// 파일 내용 → [{ row: Excel 의 줄 번호, values: 일정 값 }]. 빈 줄은 제외
export function parseEventCsv(bytes) {
  let table;
  try {
    table = parse(decode(bytes), { relax_column_count: true, trim: true });
  } catch (e) {
    if (e.status) throw e;
    throw badRequest("CSV 형식이 올바르지 않습니다. 따옴표가 빠진 칸이 있는지 확인해 주세요.");
  }

  const header = (table[0] ?? []).map(compact);
  const missing = REQUIRED.filter((label) => !header.includes(label));
  if (missing.length) throw badRequest(`첫 줄에 필요한 칸이 없습니다: ${missing.join(", ")}`);
  const unknown = header.filter((label) => label && !COLUMNS.some(([name]) => compact(name) === label));
  if (unknown.length) throw badRequest(`첫 줄에 알 수 없는 칸이 있습니다: ${unknown.join(", ")}`);

  const rows = table
    .map((cells, i) => ({ row: i + 1, cells }))
    .slice(1)
    .filter(({ cells }) => cells.some(Boolean));
  if (rows.length === 0) throw badRequest("등록할 일정이 없습니다. 둘째 줄부터 일정을 입력해 주세요.");
  if (rows.length > MAX_ROWS) throw badRequest(`한 번에 ${MAX_ROWS}건까지 등록할 수 있습니다.`);

  return rows.map(({ row, cells }) => ({
    row,
    values: Object.fromEntries(COLUMNS.map(([label, field, convert]) => [field, convert(cells[header.indexOf(compact(label))] ?? "")])),
  }));
}
