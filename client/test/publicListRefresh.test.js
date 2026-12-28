import test from 'node:test';
import assert from 'node:assert/strict';
import { publicRange, watchPublicList } from '../src/publicListRefresh.js';

const map = (id, visibility = 'PUBLIC') => ({
  id, visibility, title: '계획 ' + id, author: { type: 'STUDENT', displayName: '이름', email: 'test@example.org' },
});
const auth = () => ({ signal: new AbortController().signal });
const query = 'primaryTrackId=1&secondaryTrackId=2&jobId=3&authorType=STUDENT&recommended=true&sort=IMPORTS';

function responses(t, ...pages) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(new URL(url, 'http://localhost').searchParams);
    const result = pages.shift();
    assert.ok(result);
    return result instanceof Response ? result : Response.json(result);
  });
  return requests;
}

test('복귀 시 새 커서로 순서를 재구성하고 비공개·친구·삭제 카드와 이전 작성자를 제거한다', async t => {
  const requests = responses(t,
    { items: [map('1'), map('2')], nextCursor: '5_2' },
    { items: [map('3'), map('4')] },
    { items: [map('4', 'ANONYMOUS'), map('2', 'FRIENDS')], nextCursor: '1_4' },
    { items: [map('1', 'PRIVATE'), map('5')] });
  const first = await publicRange(query, auth(), 1);
  const more = await publicRange(query, auth(), 2, first);
  assert.deepEqual(more.items.map(m => m.id), ['1', '2', '3', '4']);
  const fresh = await publicRange(query, auth(), more.count);
  assert.deepEqual(fresh.items.map(m => m.id), ['4', '5']);
  assert.deepEqual(fresh.items[0].author, { type: 'STUDENT', displayName: null, email: null });
  assert.deepEqual(requests.map(p => p.get('cursor')), [null, '5_2', null, '1_4']);
  for (const params of requests) {
    for (const [key, value] of new URLSearchParams(query)) assert.equal(params.get(key), value);
  }
});

test('대체 조회 후에도 다음 복귀에서는 같은 조합부터 확인하며 실패와 빈 목록을 구분한다', async t => {
  const requests = responses(t, { items: [] }, { items: [map('2')] }, { items: [map('3')] },
    Response.json({ error: { code: 'UNAVAILABLE' } }, { status: 503 }), { items: [] }, { items: [] });
  assert.equal((await publicRange(query, auth(), 1)).sameFirstTrack, true);
  const exact = await publicRange(query, auth(), 2);
  assert.equal(exact.sameFirstTrack, false);
  assert.equal(exact.items[0].id, '3');
  await assert.rejects(publicRange(query, auth(), 1), { status: 503 });
  assert.deepEqual((await publicRange(query, auth(), 1)).items, []);
  assert.deepEqual(requests.map(p => p.get('secondaryTrackId')), ['2', null, '2', '2', '2', null]);
});

test('숨김·복귀·연속 포커스는 이전 요청을 취소하고 한 번만 갱신한다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const target = new EventTarget();
  const doc = target.document = new EventTarget();
  const signals = [];
  let shown = true;
  const stop = watchPublicList(target, () => { shown = false; }, signal => signals.push(signal));
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(shown, false);
  assert.ok(signals[0].aborted);
  t.mock.timers.tick(1000);
  assert.equal(signals.length, 1);
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  target.dispatchEvent(new Event('focus'));
  target.dispatchEvent(new Event('focus'));
  t.mock.timers.tick(200);
  assert.equal(signals.length, 2);
  target.dispatchEvent(new Event('focus'));
  stop();
  assert.ok(signals[1].aborted);
  target.dispatchEvent(new Event('focus'));
  t.mock.timers.tick(200);
  assert.equal(signals.length, 2);
});

test('계정 교체 후 늦은 성공과 인증 오류가 현재 목록과 세션에 영향을 주지 않는다', async t => {
  const pending = [];
  let expired = false;
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => pending.push(resolve)));
  const old = new AbortController();
  const read = () => publicRange('', { token: 'old', signal: old.signal, onUnauthenticated: () => { expired = true; } }, 1);
  const late = read(), unauthorized = read();
  old.abort();
  const current = publicRange('', { ...auth(), token: 'current' }, 1);
  pending[2](Response.json({ items: [map('3')] }));
  assert.equal((await current).items[0].id, '3');
  pending[0](Response.json({ items: [map('1')] }));
  pending[1](new Response(null, { status: 401 }));
  await assert.rejects(late, { name: 'AbortError' });
  await assert.rejects(unauthorized, { status: 401 });
  assert.equal(expired, false);
});
