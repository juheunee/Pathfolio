import test from 'node:test';
import assert from 'node:assert/strict';
import { canAdd, changeFilter, coursePlacement, courseQuery } from '../src/courseApi.js';

test('검색어 공백 정리, 0학점과 커서 보존, 미지원 조건 제외', () => {
  assert.deepEqual(Object.fromEntries(courseQuery({ query: ' 한글 ', credits: '0', trackId: '', earned: true }, '9')),
    { query: '한글', limit: '20', credits: '0', cursor: '9' });
});

test('교양 구분과 트랙은 함께 고르지 않고, 영역은 선택필수교양에서만 유지', () => {
  const major = { trackId: '1', category: 'MAJOR_REQUIRED' };
  assert.deepEqual(changeFilter(major, 'category', 'LIBERAL_REQUIRED'), { trackId: '', category: 'LIBERAL_REQUIRED', liberalArea: '' });
  assert.equal(changeFilter(major, 'category', 'MAJOR_ELECTIVE').trackId, '1');
  assert.equal(changeFilter(major, 'trackId', '2').category, 'MAJOR_REQUIRED');

  const area = { category: 'LIBERAL_DISTRIBUTION', liberalArea: '융합적 상상력' };
  assert.equal(courseQuery(area).get('liberalArea'), '융합적 상상력');
  assert.equal(changeFilter(area, 'termCode', '1').liberalArea, '융합적 상상력');
  assert.equal(changeFilter(area, 'trackId', '').category, 'LIBERAL_DISTRIBUTION');
  assert.deepEqual(changeFilter(area, 'trackId', '2'), { trackId: '2', category: '', liberalArea: '' });
  assert.equal(changeFilter(area, 'category', 'LIBERAL_GENERAL').liberalArea, '');
});

test('경고만 허용하고 차단 또는 불완전한 판정은 저장하지 않는다', () => {
  const ok = { allowed: true, warnings: [{ message: '주의' }], blockingIssues: [] };
  assert.equal(canAdd(ok), true);
  assert.equal(canAdd({ ...ok, allowed: false }), false);
  assert.equal(canAdd({ ...ok, blockingIssues: [{}] }), false);
  assert.equal(canAdd(null), false);
});

test('임시 학기 차단 및 검증과 저장 요청 구분', async t => {
  const req = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const input = { termId: '2', courseId: '3', isRetake: false };
  assert.throws(() => coursePlacement({}, '1', { ...input, termId: 'temp' }));
  await coursePlacement({}, '1', input);
  await coursePlacement({}, '1', input, true);
  await coursePlacement({}, '1', { ...input, recognizedTrackId: '' }, true);
  await coursePlacement({}, '1', { ...input, recognizedTrackId: '5' }, true);
  const calls = req.mock.calls.map(c => c.arguments);
  assert.deepEqual(calls.map(([url, opts]) => [url, JSON.parse(opts.body)]), [
    ['/api/v1/roadmaps/1/plan-check', input],
    ['/api/v1/roadmaps/1/items', { ...input, kind: 'COURSE' }],
    ['/api/v1/roadmaps/1/items', { ...input, kind: 'COURSE' }],
    ['/api/v1/roadmaps/1/items', { ...input, kind: 'COURSE', recognizedTrackId: '5' }],
  ]);
});
