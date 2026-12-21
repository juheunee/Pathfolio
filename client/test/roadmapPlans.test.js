import test from 'node:test';
import assert from 'node:assert/strict';
import { byCareerYear, canRemoveTerm, goalChanges, savePlan, termOptions } from '../src/roadmapPlans.js';

const summer = { id: '12', planYear: 1, termCode: 'SUMMER', items: [] };
const goal = { id: '5', yearAfterGraduation: 1, kind: 'EMPLOYMENT', title: '취업', memo: '준비', sortOrder: 0 };

test('같은 학년의 등록된 학기만 비활성화한다', () => {
  assert.deepEqual(termOptions([summer], 1).map(o => o.disabled), [true, false, false]);
  assert.equal(termOptions([summer], 2).some(o => o.disabled), false);
});

test('카드가 없다고 확인한 추가 학기만 삭제한다', () => {
  assert.equal(canRemoveTerm(summer), true);
  for (const patch of [{ termCode: '1' }, { termCode: '2' }, { items: [{}] }, { items: null }, { incomplete: true }])
    assert.equal(canRemoveTerm({ ...summer, ...patch }), false);
});

test('연차별 순서와 ID를 정렬하고 원본은 유지한다', () => {
  const list = [{ ...goal, id: '1', sortOrder: 1 }, { ...goal, id: '10' }, goal, { ...goal, yearAfterGraduation: 3 }];
  assert.deepEqual(byCareerYear(list, 1).map(g => g.id), ['5', '10', '1']);
  assert.equal(list[0].id, '1');
  assert.deepEqual(byCareerYear(list, 5), []);
});

test('목표 입력 경계값과 유형, 공백을 검증한다', () => {
  for (const patch of [{ yearAfterGraduation: 0 }, { yearAfterGraduation: 6 }, { title: '  ' },
    { kind: 'JOB' }, { title: '가'.repeat(201) }, { memo: '나'.repeat(501) }])
    assert.equal(goalChanges({ ...goal, ...patch }), null);
  assert.ok(goalChanges({ ...goal, title: '가'.repeat(200), memo: '나'.repeat(500) }));
});

test('생성 시 정렬을 위임하고 수정 시 변경한 값만 보낸다', () => {
  assert.deepEqual(goalChanges({ ...goal, memo: '' }), { yearAfterGraduation: 1, kind: 'EMPLOYMENT', title: '취업' });
  assert.deepEqual(goalChanges({ ...goal, title: ' 취업 ' }, goal), {});
  assert.deepEqual(goalChanges({ ...goal, memo: ' ', yearAfterGraduation: 5 }, goal), { memo: null, yearAfterGraduation: 5 });
});

test('학기와 목표 요청 경로, PATCH와 204 삭제, 빈 변경 차단', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, opts) => {
    calls.push([path, opts.method, opts.body]);
    return opts.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
  });
  await savePlan({}, '7', 'terms', undefined, { planYear: 1, termCode: 'SUMMER' });
  await savePlan({}, '7', 'milestones', '5', { memo: null });
  assert.equal(await savePlan({}, '7', 'terms', '12', null), null);
  assert.throws(() => savePlan({}, '7', 'milestones', '5', {}));
  assert.deepEqual(calls, [
    ['/api/v1/roadmaps/7/terms', 'POST', '{"planYear":1,"termCode":"SUMMER"}'],
    ['/api/v1/roadmaps/7/milestones/5', 'PATCH', '{"memo":null}'],
    ['/api/v1/roadmaps/7/terms/12', 'DELETE', undefined],
  ]);
});
