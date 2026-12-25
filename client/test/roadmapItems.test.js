import test from 'node:test';
import assert from 'node:assert/strict';
import { itemActions, itemChanges } from '../src/roadmapItems.js';

const item = { id: '7', termId: '2', title: '교과', credits: 3, resultNote: '기록', isCompleted: true };
const draft = { termId: '2', position: 1, note: '기록', completed: true };
const changes = fields => itemChanges(item, { ...draft, ...fields }, 1);

test('변경 없는 카드와 읽기 전용 정보는 전송하지 않는다', () => {
  assert.deepEqual(changes({ title: '다른 제목', credits: 9 }), {});
});

test('학기 이동은 서버가 끝에 배치하고 동일 학기는 0부터 정렬한다', () => {
  assert.deepEqual(changes({ termId: '4', position: 0 }), { termId: '4' });
  assert.deepEqual(changes({ position: 0 }), { sortOrder: 0 });
});

test('완료 일시는 서버에 맡기고 빈 메모는 null로 삭제한다', () => {
  assert.deepEqual(changes({ completed: false, note: '' }), { isCompleted: false, resultNote: null });
  assert.deepEqual(changes({ note: '가'.repeat(500) }), { resultNote: '가'.repeat(500) });
  assert.deepEqual(itemChanges({ ...item, isCompleted: false }, draft, 1), { isCompleted: true });
});

test('인정 트랙은 바꿨을 때만 전송하고 선택 해제는 null, 저장 후 남은 졸업요건을 갱신한다', async t => {
  assert.deepEqual(changes({ recognizedTrackId: '' }), {});
  assert.deepEqual(changes({ recognizedTrackId: '5' }), { recognizedTrackId: '5' });
  assert.deepEqual(itemChanges({ ...item, recognizedTrackId: '5' }, { ...draft, recognizedTrackId: '' }, 1), { recognizedTrackId: null });

  t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const refresh = t.mock.fn();
  const api = itemActions({}, '1', '7', refresh);
  await api.update({ resultNote: '메모' });
  assert.equal(refresh.mock.callCount(), 0);
  await api.update({ recognizedTrackId: null });
  assert.equal(refresh.mock.callCount(), 1);
});

test('이동 검사는 기존 카드 ID를 사용하고 DELETE 204는 빈 응답을 허용한다', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([options.method, url, options.body && JSON.parse(options.body)]);
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
  });
  const api = itemActions({}, '1', '7');
  await api.check('3');
  await api.update({ termId: '3' });
  assert.equal(await api.remove(), null);
  assert.deepEqual(calls, [
    ['POST', '/api/v1/roadmaps/1/plan-check', { termId: '3', itemId: '7' }],
    ['PATCH', '/api/v1/roadmaps/1/items/7', { termId: '3' }],
    ['DELETE', '/api/v1/roadmaps/1/items/7', undefined],
  ]);
});

test('이동 실패의 차단 사유와 HTTP 상태를 유지한다', async t => {
  const details = { blockingIssues: [{ code: 'COURSE_NOT_OFFERED', message: '미개설' }] };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: '이동 실패', details } }, { status: 422 }));
  await assert.rejects(itemActions({}, '1', '7').update({ termId: '3' }), { status: 422, details });
});
