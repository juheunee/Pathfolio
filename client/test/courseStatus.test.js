import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowsRetake, courseHistory, courseStatus, plannedCourses } from '../src/courseStatus.js';

const course = { id: '42', myRecord: null };
function lookup(status, gradeLetter, eligible = false) {
  const history = courseHistory(
    { courses: [{ courseId: course.id, status, gradeLetter }] },
    { items: eligible ? [{ courseId: course.id }] : [] },
  );
  return courseStatus({ ...course, myRecord: { gradeLetter } }, history);
}

test('기록 없음과 미확정 성적을 구분하고 사용자 완료로 잠그지 않는다', () => {
  assert.equal(courseStatus({ ...course, isCompleted: true }).locked, false);
  assert.equal(courseStatus({ ...course, myRecord: { gradeLetter: null } }).locked, true);
  assert.equal(lookup('IN_PROGRESS', null).label, '수강 중');
  assert.equal(lookup('RETAKING', null).label, '재수강 중');
  assert.equal(lookup('RETAKING', null, true).retake, false);
});

test('원장의 이수 상태와 재수강 대상 응답을 독립적으로 사용한다', () => {
  for (const grade of ['A0', 'B0', 'P']) {
    const state = lookup('EARNED', grade);
    assert.equal(state.label, '이수 완료');
    assert.equal(state.locked, true);
    assert.ok(state.reason);
  }
  for (const grade of ['C+', 'C0', 'D+', 'D0', 'F']) {
    const state = lookup(grade === 'F' ? 'FAILED' : 'EARNED', grade, true);
    assert.equal(state.label, '재수강 가능');
    assert.equal(state.locked, false);
    assert.equal(state.reason, '');
  }
  assert.equal(lookup('FAILED', 'NP').label, '미이수');
  assert.equal(lookup('FAILED', 'NP').locked, true);
  assert.equal(lookup('EARNED', 'C+', false).retake, false);
});

test('선택한 로드맵의 등록 학기만 표시하고 재수강도 중복 추가하지 않는다', () => {
  const planned = plannedCourses([{ planYear: 2, termCode: 'SUMMER',
    items: [{ kind: 'COURSE', courseId: course.id }, { kind: 'EXTERNAL', courseId: '9' }] }]);
  const history = courseHistory({ courses: [] }, { items: [{ courseId: course.id }] });
  const state = courseStatus(course, history, planned);
  assert.equal(state.term, '2학년 여름 계절학기');
  assert.equal(state.retake, true);
  assert.match(state.reason, /등록/);
  assert.equal(planned.has('9'), false);
  assert.equal(courseStatus(course, history, plannedCourses([])).reason, '');
});

test('배치 검사와 저장 오류의 재수강 전환 신호만 수락한다', () => {
  assert.equal(allowsRetake({ retakeEligible: true }), true);
  assert.equal(allowsRetake({ blockingIssues: [{ details: { retakeEligible: true } }] }), true);
  assert.equal(allowsRetake({ retakeEligible: 'false' }), false);
  assert.equal(allowsRetake(), false);
});
