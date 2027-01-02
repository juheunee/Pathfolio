// 학사일정 표시 규칙: 홈의 다가오는 일정, 로드맵 학기 칸의 일정

// 재학 학기: 1학년 1학기 = 1, 4학년 2학기 = 8. 계절학기는 앞 정규 학기로 계산
const semesterOf = (grade, termCode) => (grade - 1) * 2 + { 1: 1, SUMMER: 1, 2: 2, WINTER: 2 }[termCode];
const inSemesters = ({ targetSemesterFrom: from, targetSemesterTo: to }, semester) => from == null || (from <= semester && semester <= to);

// 전 학년과 해당 학년 대상. 대상 재학 학기가 그 학년에 걸치면 포함하고, 학년이 없는 졸업생은 제외
const forGrade = ({ targetGrade, targetSemesterFrom: from, targetSemesterTo: to }, grade) =>
  (targetGrade == null || targetGrade === grade)
  && (from == null || (grade != null && Math.ceil(from / 2) <= grade && grade <= Math.ceil(to / 2)));

// 아직 끝나지 않은 일정 중 해당 학년 대상. 서버 응답의 시작일 순서 유지
export const upcomingEvents = (items, today, grade) => items.filter(event =>
  event.endDate >= today && forGrade(event, grade)).slice(0, 3);

// 가장 가까운 수강신청 일정과 그 학기의 로드맵 칸. 휴학해도 맞도록 입학년도가 아닌 현재 학년과 학기로 계산
// 2학기에 하는 1학기 신청은 다음 학년이고, 4학년을 넘으면 없음
export function registrationPlan(events, grade, currentTermCode) {
  const event = events.find(e => e.category === 'REGISTRATION' && e.targetYear != null);
  if (!event || !grade || !currentTermCode) return null;
  const planYear = semesterOf(1, event.targetTermCode) < semesterOf(1, currentTermCode) ? grade + 1 : grade;
  return planYear <= 4 ? { eventId: event.id, planYear, termCode: event.targetTermCode } : null;
}

export const semestersText = ({ targetSemesterFrom: from, targetSemesterTo: to }) =>
  (from === to ? from : from + '~' + to) + '학기 재학생';

// 학년은 맞지만 재학 학기가 대상 밖이거나 확인할 수 없는 학생에게만 대상을 알림. 예: 4학년 2학기의 트랙변경 신청
export const targetNotice = (event, grade, termCode) =>
  inSemesters(event, semesterOf(grade, termCode)) ? null : semestersText(event) + ' 대상';

// 일정 날짜의 재학 학기. 1~2월은 앞 학년도 2학기
function semesterOn(date, admissionYear) {
  const [year, month] = date.split('-').map(Number);
  return semesterOf((month < 3 ? year - 1 : year) - admissionYear + 1, month >= 3 && month < 9 ? '1' : '2');
}

// 로드맵의 N학년은 입학년도 + N - 1 학년도
// 대상 재학 학기는 칸의 학년이 아닌 일정 날짜로 비교. 2학년 1학기 칸의 1월 신청은 1학년 2학기 재학 중의 일정
// 학적에 휴학 정보가 없어 휴학 기간은 반영하지 않음
export const termEvents = ({ items, admissionYear }, planYear, termCode) => admissionYear == null ? []
  : (items ?? []).filter(event => event.targetYear === admissionYear + planYear - 1 && event.targetTermCode === termCode
    && (event.targetGrade == null || event.targetGrade === planYear)
    && inSemesters(event, semesterOn(event.startDate, admissionYear)));

// 학기 칸에서 계획 카드가 밀려나지 않게 일정은 최대 4줄. 5개부터 끝나지 않은 일정 3개만 먼저 보이고 나머지는 접음
// 4개는 접어도 줄 수가 같아 모두 표시
export function foldTermEvents(items, today) {
  if (items.length <= 4) return { shown: items, rest: [] };
  const shown = items.filter(event => event.endDate >= today).slice(0, 3);
  return { shown, rest: items.filter(event => !shown.includes(event)) };
}

// 같은 해면 종료일의 연도 생략. 예: 2027.2.16 ~ 2.18
export function periodText({ startDate, endDate }) {
  const text = date => date.split('-').map(Number).join('.');
  if (startDate === endDate) return text(startDate);
  const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
  return text(startDate) + ' ~ ' + text(sameYear ? endDate.slice(5) : endDate);
}

// 기기 시간대 기준 오늘 날짜(YYYY-MM-DD)
export const todayText = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  .map(part => String(part).padStart(2, '0')).join('-');
