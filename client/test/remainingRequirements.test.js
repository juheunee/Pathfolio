import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSimulation, shortfalls, unchosenTrackItems } from '../src/remainingRequirements.js';
import { itemActions } from '../src/roadmapItems.js';

test('총 부족 학점과 하위 요건을 합산하지 않고 영역과 포인트를 구분한다', () => {
  const missingCredits = [
    { key: 'TOTAL_CREDITS', label: '총계', shortBy: 3 },
    { key: 'TRACK_TOTAL:2', label: '트랙', shortBy: 6 },
    { key: 'LIBERAL_AREAS', label: '교양', shortBy: 2 },
    { key: 'EXTRACURRICULAR_POINTS', label: '비교과', shortBy: 50 },
  ];
  assert.deepEqual(shortfalls({ missingCredits }), {
    main: ['총계 3학점 부족', '트랙 6학점 부족', '비교과 50포인트 부족'], details: ['교양 2영역 부족'],
  });
  assert.deepEqual(shortfalls({}), { main: [], details: [] });
});

test('인정 트랙을 고르지 않아 자동 배정한 카드만 미선택으로 센다', () => {
  assert.deepEqual(unchosenTrackItems({ plannedAssignments: [
    { itemId: '1', trackId: '2', assumed: true }, { itemId: '2', trackId: '1', assumed: false }, { itemId: '3', bucket: 'GENERAL_ELECTIVE' },
  ] }), ['1']);
  assert.deepEqual(unchosenTrackItems(undefined), []);
});

test('이동·삭제 성공만 갱신하며 검사·메모·정렬·실패는 제외한다', async t => {
  let count = 0, fail = false;
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: fail ? 422 : 200 }));
  const api = itemActions({}, '1', '7', () => count++);
  await api.check('2');
  await api.update({ resultNote: 'test', sortOrder: 1 });
  assert.equal(count, 0);
  await api.update({ termId: '2' });
  assert.equal(count, 1);
  await api.remove();
  fail = true;
  await assert.rejects(api.update({ termId: '3' }));
  await assert.rejects(api.remove());
  assert.equal(count, 2);
});

test('취소된 요청이 늦게 도착해도 새 결과를 유지한다', async t => {
  const first = Promise.withResolvers();
  const controller = new AbortController();
  const seen = [];
  const report = { roadmapId: '1', basis: {}, eligibleWithPlan: true, missingCredits: [], missingCourses: [] };
  t.mock.method(globalThis, 'fetch', async (_, { signal }) =>
    signal === controller.signal ? first.promise : Response.json(report));
  const old = loadSimulation('1', {}, controller.signal, result => seen.push(result));
  controller.abort();
  await loadSimulation('1', {}, new AbortController().signal, result => seen.push(result));
  first.resolve(Response.json({ ...report, eligibleWithPlan: false }));
  await old;
  assert.deepEqual(seen, [{ data: report }]);
});

test('다른 로드맵과 불완전한 응답은 충족으로 표시하지 않는다', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ roadmapId: '1', basis: {}, eligibleWithPlan: true }));
  for (const id of ['1', '2']) {
    const results = [];
    await loadSimulation(id, {}, new AbortController().signal, result => results.push(result));
    assert.ok(results[0].error);
  }
});
