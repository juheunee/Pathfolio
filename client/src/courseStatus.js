import { statusLabels, semesters } from './academicRecords.js';

export function courseHistory(records, options) {
  return {
    records: new Map(records.courses.map(c => [c.courseId, c])),
    eligible: options && new Set(options.items.map(c => c.courseId)),
  };
}

export function plannedCourses(terms) {
  const planned = new Map();
  for (const term of terms) {
    for (const item of term.items) {
      if (item.kind === 'COURSE') planned.set(item.courseId, term.planYear + '학년 ' + semesters[term.termCode]);
    }
  }
  return planned;
}

export function courseStatus(course, history, planned) {
  const record = history?.records.get(course.id);
  const current = record?.status;
  const taking = current === 'IN_PROGRESS' || current === 'RETAKING' ||
    (course.myRecord != null && course.myRecord.gradeLetter === null);
  const retake = !taking && history?.eligible?.has(course.id) === true;
  const known = current === 'EARNED' || current === 'FAILED';
  const locked = taking || (known && !!history?.eligible && !retake);
  const term = planned?.get(course.id);
  const label = taking ? (current === 'RETAKING' ? '재수강 중' : '수강 중')
    : retake ? '재수강 가능' : statusLabels[current];
  const reason = term ? '현재 로드맵에 이미 등록된 과목입니다.'
    : taking ? '현재 수강 중이며 성적이 확정되지 않았습니다.'
    : locked ? (current === 'FAILED' ? '미이수 과목이지만 서버의 재수강 대상에 포함되지 않습니다.'
      : '이미 이수한 과목으로 수강 계획에 추가할 수 없습니다.')
    : '';
  return { label, locked, retake, term, reason };
}

export function allowsRetake(details) {
  return details?.retakeEligible === true ||
    details?.blockingIssues?.some(issue => issue.details?.retakeEligible === true) === true;
}
