import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { BY_SEMESTER, emptyForm, importEvents, importSummary, targetText, termText, toBody, toForm } from '../src/adminSchedule.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const event = {
  id: '3', title: '2027-1학기 수강신청', category: 'REGISTRATION', startDate: '2027-02-09', endDate: '2027-02-12',
  targetGrade: null, targetSemesterFrom: null, targetSemesterTo: null, targetYear: 2027, targetTermCode: '1', description: null, sourceNote: null, isSample: true,
};

test('빈 입력칸은 null, 학년과 연도는 숫자로 보내고 제목 앞뒤 공백은 뺌', () => {
  const body = toBody({ ...emptyForm, title: '  트랙 선택 신청 ', startDate: '2027-11-08', endDate: '2027-11-12',
    targetGrade: '1', targetYear: '2027', targetTermCode: '2', description: '   ' });
  assert.deepEqual(body, { title: '트랙 선택 신청', category: 'REGISTRATION', startDate: '2027-11-08', endDate: '2027-11-12',
    targetGrade: 1, targetSemesterFrom: null, targetSemesterTo: null, targetYear: 2027, targetTermCode: '2', description: null, sourceNote: null, isSample: false });
});

test('수정할 일정을 입력칸으로 옮겼다가 그대로 저장하면 원래 값과 같음', () => {
  const { id, ...rest } = event;
  assert.equal(toForm(event).description, '');
  assert.deepEqual(toBody(toForm(event)), rest);
  const bySemester = { ...rest, targetSemesterFrom: 3, targetSemesterTo: 7 };
  assert.equal(toForm(bySemester).targetGrade, BY_SEMESTER);
  assert.deepEqual(toBody(toForm(bySemester)), bySemester);
  // 재학 학기로 정했다가 학년으로 바꾸면 학기 범위는 보내지 않음
  assert.deepEqual(toBody({ ...toForm(bySemester), targetGrade: '4' }), { ...rest, targetGrade: 4 });
});

test('대상은 학년이 없으면 전 학년, 표시 학기는 정하지 않으면 -', () => {
  assert.equal(targetText(event), '전 학년');
  assert.equal(targetText({ targetGrade: 1 }), '1학년');
  assert.equal(targetText({ ...event, targetSemesterFrom: 3, targetSemesterTo: 7 }), '3~7학기 재학생');
  assert.equal(targetText({ ...event, targetSemesterFrom: 8, targetSemesterTo: 8 }), '8학기 재학생');
  assert.equal(termText(event), '2027년 1학기');
  assert.equal(termText({ targetYear: null, targetTermCode: null }), '-');
});

test('표시 학기를 지우면 숨은 연도 칸의 값은 보내지 않음', () => {
  assert.equal(toBody({ ...toForm(event), targetTermCode: '' }).targetYear, null);
});

test('CSV 미리보기와 등록은 파일 내용을 그대로 보내고 주소로만 구분', async () => {
  const requests = [];
  globalThis.fetch = async (url, { method, headers, body }) => { requests.push([url, method, headers['Content-Type'], body]); return Response.json({}); };
  const bytes = new Uint8Array([0xec, 0xa0, 0x9c]);
  await importEvents({ token: 't' }, bytes, true);
  await importEvents({ token: 't' }, bytes);
  assert.deepEqual(requests, [
    ['/api/v1/admin/academic-events/imports?dryRun=true', 'POST', 'text/csv', bytes],
    ['/api/v1/admin/academic-events/imports', 'POST', 'text/csv', bytes],
  ]);
});

test('등록 결과 문구는 건너뛴 일정이 있을 때만 건너뜀 건수를 표시', () => {
  assert.equal(importSummary({ createdCount: 8, skippedCount: 1 }), '8건을 등록했습니다. 이미 있는 1건은 건너뛰었습니다.');
  assert.equal(importSummary({ createdCount: 8, skippedCount: 0 }), '8건을 등록했습니다.');
});
