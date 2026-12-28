import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsFileName, analyticsFilters, getAnalyticsFile, percent } from '../src/adminAnalytics.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('집계 조건은 올바른 학부 ID와 학년, 졸업생만 사용하고 나머지는 버림', () => {
  assert.equal(analyticsFilters(new URLSearchParams('departmentId=2&gradeLevel=ALUMNI&page=3')).toString(), 'departmentId=2&gradeLevel=ALUMNI');
  assert.equal(analyticsFilters(new URLSearchParams('departmentId=abc&gradeLevel=5')).toString(), '');
});

test('비율은 정수로 반올림하고 전체가 0이면 0', () => {
  assert.equal(percent(52, 53), 98);
  assert.equal(percent(0, 0), 0);
});

test('파일 요청에 형식과 화면 조건을 함께 보내고 받은 내용을 그대로 돌려줌', async () => {
  let requested;
  globalThis.fetch = async (url, options) => { requested = [url, options.headers.Authorization]; return new Response('구분,값'); };
  const file = await getAnalyticsFile('departmentId=2&gradeLevel=ALUMNI', 'csv', { token: 't' });
  assert.deepEqual(requested, ['/api/v1/admin/analytics/export?format=csv&departmentId=2&gradeLevel=ALUMNI', 'Bearer t']);
  assert.equal(await file.text(), '구분,값');
});

test('파일 요청이 실패하면 서버의 안내 문구로 오류 처리', async () => {
  globalThis.fetch = async () => Response.json({ error: { code: 'TOO_FEW_ACCOUNTS', message: '집계 대상 부족' } }, { status: 422 });
  await assert.rejects(getAnalyticsFile('', 'xlsx', { token: 't' }), { status: 422, message: '집계 대상 부족' });
});

test('파일 이름에 내려받은 날짜와 형식을 표시', () => {
  assert.equal(analyticsFileName('xlsx', new Date(2027, 0, 4)), 'pathfolio-집계-20270104.xlsx');
});
