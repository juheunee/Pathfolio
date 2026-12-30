import test from 'node:test';
import assert from 'node:assert/strict';
import { creditDisplay, getAcademicProgress } from '../src/academicProgress.js';

test('졸업 기준 표시는 취득 값만 사용하고 미제공 기준은 보류한다', () => {
  assert.deepEqual(creditDisplay({ actual: 85, required: 130, withPlan: 132 }),
    { actual: 85, required: 130, left: 45, percent: 65 });
  assert.equal(creditDisplay({ actual: 133, required: 130 }).left, 0);
  for (const row of [undefined, { actual: null, required: 130 }, { actual: 0, required: 0 }]) {
    assert.equal(creditDisplay(row), null);
  }
});

test('대표 로드맵의 진행률만 같은 취소 신호로 조회하고 잘못된 응답을 거부한다', async t => {
  const { signal } = new AbortController();
  const map = { id: '2', isRepresentative: true };
  const report = { roadmapId: '2', creditsByCategory: [], extracurricular: { byCategory: [] }, roadmapCompletion: {} };
  const replies = [{ items: [{ id: '1' }, map] }, report, { items: [] }, { items: [map] }, { ...report, roadmapId: '1' }];
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.signal, signal);
    paths.push(path);
    return Response.json(replies.shift());
  });
  const read = () => getAcademicProgress('test', undefined, signal);
  assert.deepEqual(await read(), { map, report });
  assert.deepEqual(await read(), {});
  await assert.rejects(read(), /이수 기준/);
  assert.deepEqual(paths, ['/api/v1/me/roadmaps', '/api/v1/roadmaps/2/progress',
    '/api/v1/me/roadmaps', '/api/v1/me/roadmaps', '/api/v1/roadmaps/2/progress']);
});
