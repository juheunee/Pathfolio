import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyForm, targetText, toBody, toForm } from '../src/adminSchedule.js';

const event = {
  id: '3', title: '2027-1학기 수강신청', category: 'REGISTRATION', startDate: '2027-02-09', endDate: '2027-02-12',
  targetGrade: null, targetYear: 2027, targetTermCode: '1', description: null, sourceNote: null, isSample: true,
};

test('빈 입력칸은 null, 학년과 연도는 숫자로 보내고 제목 앞뒤 공백은 뺌', () => {
  const body = toBody({ ...emptyForm, title: '  트랙 선택 신청 ', startDate: '2027-11-08', endDate: '2027-11-12',
    targetGrade: '1', targetYear: '2027', targetTermCode: '2', description: '   ' });
  assert.deepEqual(body, { title: '트랙 선택 신청', category: 'REGISTRATION', startDate: '2027-11-08', endDate: '2027-11-12',
    targetGrade: 1, targetYear: 2027, targetTermCode: '2', description: null, sourceNote: null, isSample: false });
});

test('수정할 일정을 입력칸으로 옮겼다가 그대로 저장하면 원래 값과 같음', () => {
  const { id, ...rest } = event;
  assert.equal(toForm(event).description, '');
  assert.deepEqual(toBody(toForm(event)), rest);
});

test('대상 표시: 학년이 없으면 전 학년, 대상 학기가 없으면 학기 무관', () => {
  assert.equal(targetText(event), '전 학년 · 2027년 1학기');
  assert.equal(targetText({ targetGrade: 1, targetYear: null, targetTermCode: null }), '1학년 · 학기 무관');
});
