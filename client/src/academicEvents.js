// 학사일정 표시 규칙: 홈의 다가오는 일정, 로드맵 학기 칸의 일정

// 아직 끝나지 않은 일정 중 전 학년과 해당 학년 대상. 서버 응답의 시작일 순서 유지
export const upcomingEvents = (items, today, grade) => items.filter(event =>
  event.endDate >= today && (event.targetGrade == null || event.targetGrade === grade)).slice(0, 3);

// 로드맵의 N학년은 입학년도 + N - 1 학년도
// 학적에 휴학 정보가 없어 휴학 기간은 반영하지 않음
export const termEvents = ({ items, admissionYear }, planYear, termCode) => admissionYear == null ? []
  : (items ?? []).filter(event => event.targetYear === admissionYear + planYear - 1 && event.targetTermCode === termCode
    && (event.targetGrade == null || event.targetGrade === planYear));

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
