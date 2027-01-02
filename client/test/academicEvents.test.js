import test from 'node:test';
import assert from 'node:assert/strict';
import { foldTermEvents, periodText, registrationPlan, targetNotice, termEvents, todayText, upcomingEvents } from '../src/academicEvents.js';
import { nextRegularTerm } from '../src/roadmapBoard.js';

const event = (title, startDate, endDate, targetGrade = null, targetYear = null, targetTermCode = null) =>
  ({ title, startDate, endDate, targetGrade, targetYear, targetTermCode });
const items = [
  event('트랙선택', '2026-11-02', '2026-11-20', 1, 2026, '2'),
  event('계절학기', '2026-12-21', '2027-01-12', null, 2026, 'WINTER'),
  event('이수구분 변경', '2027-01-11', '2027-01-13', 4, 2026, '2'),
  { ...event('트랙변경', '2027-01-18', '2027-01-22', null, 2027, '1'), targetSemesterFrom: 3, targetSemesterTo: 7 },
  event('수강신청', '2027-02-16', '2027-02-18', null, 2027, '1'),
  event('등록', '2027-02-19', '2027-02-25', null, 2027, '1'),
];
const titles = list => list.map(e => e.title);

test('다가오는 일정: 끝난 일정과 다른 학년 일정을 빼고 진행 중인 일정부터 3개', () => {
  assert.deepEqual(titles(upcomingEvents(items, '2026-12-24', 3)), ['계절학기', '트랙변경', '수강신청']);
  assert.deepEqual(titles(upcomingEvents(items, '2026-12-24', 4)), ['계절학기', '이수구분 변경', '트랙변경']);
  // 종료일 당일까지 표시, 학년이 없는 계정은 전 학년 일정만
  assert.deepEqual(titles(upcomingEvents(items, '2027-01-12', null)), ['계절학기', '수강신청', '등록']);
  assert.deepEqual(upcomingEvents(items, '2027-03-01', 3), []);
});

test('3~7학기 대상 일정은 1학년에게 숨기고, 대상이 아닌 4학년 2학기에만 대상을 알림', () => {
  assert.deepEqual(titles(upcomingEvents(items, '2026-12-28', 1)), ['계절학기', '수강신청', '등록']);
  for (const grade of [2, 3, 4]) assert.ok(titles(upcomingEvents(items, '2026-12-28', grade)).includes('트랙변경'));

  const change = items.find(e => e.title === '트랙변경');
  assert.equal(targetNotice(change, 4, '2'), '3~7학기 재학생 대상');
  for (const [grade, term] of [[2, '1'], [2, '2'], [3, '2'], [4, '1'], [4, 'SUMMER']]) assert.equal(targetNotice(change, grade, term), null);
  // 현재 학기를 모르면 대상을 알려 학생이 직접 확인
  assert.equal(targetNotice(change, 3, null), '3~7학기 재학생 대상');
  assert.equal(targetNotice(items.find(e => e.title === '수강신청'), 4, '2'), null);
});

test('학기 칸 일정: 입학년도로 학년도를 구해 2월 수강신청도 1학기 칸에 표시', () => {
  const schedule = { items, admissionYear: 2024 };
  assert.deepEqual(titles(termEvents(schedule, 4, '1')), ['트랙변경', '수강신청', '등록']);
  assert.deepEqual(titles(termEvents(schedule, 3, 'WINTER')), ['계절학기']);
  // 1학년 대상 트랙선택은 2026학번의 1학년 2학기에만 표시
  assert.deepEqual(termEvents(schedule, 3, '2'), []);
  assert.deepEqual(titles(termEvents({ items, admissionYear: 2026 }, 1, '2')), ['트랙선택']);
  // 1월 트랙변경은 일정 날짜에 3~7학기인 학번에만 표시. 2026학번의 2학년 1학기 칸은 아직 1학년 2학기라 제외
  assert.deepEqual(titles(termEvents({ items, admissionYear: 2026 }, 2, '1')), ['수강신청', '등록']);
  assert.deepEqual(titles(termEvents({ items, admissionYear: 2025 }, 3, '1')), ['트랙변경', '수강신청', '등록']);
  assert.deepEqual(titles(termEvents({ items, admissionYear: 2023 }, 5, '1')), ['수강신청', '등록']);
  // 조회 전이거나 입학년도가 없는 계정은 빈 목록
  assert.deepEqual(termEvents({}, 1, '1'), []);
  assert.deepEqual(termEvents({ items, admissionYear: null }, 1, '1'), []);
});

test('학기 칸 접기: 5개부터 끝나지 않은 일정 3개만 먼저 표시하고 나머지는 빠짐없이 접음', () => {
  const many = Array.from({ length: 10 }, (_, i) => event('일정' + (i + 1), `2027-03-${10 + i}`, `2027-03-${10 + i}`));
  const { shown, rest } = foldTermEvents(many, '2027-03-13');
  assert.deepEqual(titles(shown), ['일정4', '일정5', '일정6']);
  assert.deepEqual(titles(rest), ['일정1', '일정2', '일정3', '일정7', '일정8', '일정9', '일정10']);
  // 모두 끝난 학기는 전부 접고, 4개 이하는 끝난 일정도 모두 표시
  assert.equal(foldTermEvents(many, '2027-06-01').shown.length, 0);
  assert.equal(foldTermEvents(many, '2027-06-01').rest.length, 10);
  assert.deepEqual(foldTermEvents(many.slice(0, 4), '2027-06-01'), { shown: many.slice(0, 4), rest: [] });
});

test('기간 표시: 하루 일정, 같은 해, 해를 넘기는 일정', () => {
  assert.equal(periodText({ startDate: '2027-02-19', endDate: '2027-02-19' }), '2027.2.19');
  assert.equal(periodText({ startDate: '2027-02-16', endDate: '2027-02-18' }), '2027.2.16 ~ 2.18');
  assert.equal(periodText({ startDate: '2026-12-21', endDate: '2027-01-12' }), '2026.12.21 ~ 2027.1.12');
  assert.equal(todayText(new Date(2027, 0, 5)), '2027-01-05');
});

test('수강신청 일정에서 그 학기의 로드맵 칸을 찾고 졸업 학년을 넘으면 없음', () => {
  const registration = { ...items[4], id: '7', category: 'REGISTRATION' };
  const list = [{ ...items[3], id: '6', category: 'TRACK_SELECTION' }, registration, { ...registration, id: '8' }];
  // 수강신청과 정정이 함께 있으면 먼저 오는 일정에만 표시
  assert.deepEqual(registrationPlan(list, 3, '2'), { eventId: '7', planYear: 4, termCode: '1' });
  assert.equal(registrationPlan(list, 4, '2'), null);
  assert.equal(registrationPlan(list, null, null), null);
  assert.equal(registrationPlan([{ ...registration, targetYear: null }], 3, '2'), null);
  assert.equal(registrationPlan(list.slice(0, 1), 3, '2'), null);
});

test('수강신청 일정의 로드맵 칸은 지난 회고가 표시되는 다음 정규 학기와 같음', () => {
  const to = (grade, now, target) => {
    const plan = registrationPlan([{ ...items[4], id: '7', category: 'REGISTRATION', targetTermCode: target }], grade, now);
    return plan && { planYear: plan.planYear, termCode: plan.termCode };
  };
  for (const grade of [1, 2, 3, 4]) for (const [now, target] of [['2', '1'], ['WINTER', '1'], ['1', '2'], ['SUMMER', '2']]) {
    assert.deepEqual(to(grade, now, target), nextRegularTerm({ planYear: grade, termCode: now }));
  }
  // 계절학기 신청과, 학기가 시작된 뒤의 정정은 같은 학년
  assert.deepEqual(to(2, '2', 'WINTER'), { planYear: 2, termCode: 'WINTER' });
  assert.deepEqual(to(3, '1', '1'), { planYear: 3, termCode: '1' });
});
