import test from 'node:test';
import assert from 'node:assert/strict';
import { canAdd, coursePlacement, courseQuery } from '../src/courseApi.js';

test('검색어 공백 정리, 0학점과 커서 보존, 미지원 조건 제외', () => {
  assert.deepEqual(Object.fromEntries(courseQuery({ query: ' 한글 ', credits: '0', trackId: '', earned: true }, '9')),
    { query: '한글', limit: '20', credits: '0', cursor: '9' });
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
