import test from 'node:test';
import assert from 'node:assert/strict';
import { checkImport, clearImports, importOperation, importRequest, saveVisibility, sharingError, visibilityBody } from '../src/sharing.js';

test('공개 범위 저장은 서버의 변경 결과를 반환하고 실패 응답은 거부한다', async t => {
  t.mock.method(globalThis, 'fetch', async (_, { body }) => Response.json(JSON.parse(body)));
  for (const visibility of ['FRIENDS', 'PUBLIC', 'PRIVATE', 'ANONYMOUS']) {
    const result = await saveVisibility({}, '7', { visibility, showName: true });
    assert.equal(result.visibility, visibility);
  }
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 }));
  await assert.rejects(saveVisibility({}, '7', { visibility: 'PRIVATE' }), { status: 404 });
});

function storage() {
  const entries = new Map();
  return { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) };
}

const full = importRequest('7');
const card = importRequest('7', '301', '9', '52');

test('공개 이외 범위에서는 작성자 정보를 항상 제거한다', () => {
  for (const visibility of ['FRIENDS', 'PRIVATE', 'ANONYMOUS']) {
    assert.deepEqual(visibilityBody({ visibility, showName: true, showEmail: true }),
      { visibility, showName: false, showEmail: false });
  }
  assert.throws(() => saveVisibility({}, '7', { visibility: 'PUBLIC' }), /선택/);
});

test('공개 범위 변경은 학생이 직접 선택한 항목만 보낸다', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '7' }));
  await saveVisibility({}, '7', { visibility: 'PUBLIC', showEmail: true });
  const [path, init] = request.mock.calls[0].arguments;
  assert.equal(path, '/api/v1/roadmaps/7/visibility');
  assert.equal(init.method, 'PATCH');
  assert.deepEqual(JSON.parse(init.body), { visibility: 'PUBLIC', showName: false, showEmail: true });
});

test('전체 가져오기는 원본 ID, 카드 가져오기는 대상 URL과 실제 원본 카드·학기 ID를 쓴다', () => {
  assert.deepEqual(full, { path: '/roadmaps/imports', body: { sourceRoadmapId: '7' } });
  assert.deepEqual(card, { path: '/roadmaps/9/items/import', body: { sourceItemId: '301', termId: '52' } });
  assert.throws(() => importRequest('7', '301', '9', ''));
  assert.throws(() => importRequest('7', '301', '', '52'));
});

test('응답 유실 후 다시 열어도 동일 요청 키를 재사용하고 성공 후 새 작업에는 새 키를 쓴다', async t => {
  const store = storage();
  const keys = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    keys.push(init.headers['Idempotency-Key']);
    if (keys.length === 1) throw new Error();
    return Response.json({ id: '11' }, { status: 201 });
  });
  await assert.rejects(importOperation(card, store).submit({}));
  const retry = importOperation(card, store);
  assert.ok(retry.pending());
  await retry.submit({});
  assert.ok(!retry.pending());
  await importOperation(card, store).submit({});
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
});

test('원본 및 대상 변경은 이전 미확인 작업과 다른 키를 사용한다', async t => {
  const store = storage();
  const keys = new Set();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    keys.add(init.headers['Idempotency-Key']);
    return Response.json({}, { status: 503 });
  });
  for (const request of [full, importRequest('8'), card, importRequest('7', '302', '9', '52'),
    importRequest('7', '301', '10', '52'), importRequest('7', '301', '9', '53')]) {
    await assert.rejects(importOperation(request, store).submit({}));
  }
  assert.equal(keys.size, 6);
});

test('연속 클릭과 저장 성공 후 재조회 실패에도 POST는 1회만 보낸다', async t => {
  const post = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '23' }, { status: 201 }));
  const op = importOperation(full, storage());
  const first = op.submit({});
  assert.equal(first, op.submit({}));
  await assert.rejects(first.then(() => { throw new Error('조회 실패'); }));
  assert.equal((await op.submit({})).id, '23');
  assert.equal(post.mock.callCount(), 1);
});

test('재수강 가능 응답에만 재검증하고 서버의 경고를 유지한다', async t => {
  const flags = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/v1/roadmaps/9/plan-check');
    flags.push(JSON.parse(init.body).isRetake);
    return Response.json(flags.length === 1 ? { blockingIssues: [{ details: { retakeEligible: true } }] }
      : { allowed: true, blockingIssues: [], warnings: [{ code: 'CREDIT_LIMIT_EXCEEDED' }] });
  });
  const check = await checkImport({}, '9', '52', '11');
  assert.deepEqual(flags, [false, true]);
  assert.equal(check.retake, true);
  assert.equal(check.warnings.length, 1);
});

test('접근 제한과 중복 요청 키는 사용자에게 구분해서 안내한다', () => {
  assert.match(sharingError({ status: 404 }), /접근/);
  assert.match(sharingError({ code: 'STATE_CONFLICT' }), /이전 요청/);
  assert.equal(sharingError({ status: 422, details: { blockingIssues: [{ message: '미개설' }] } }), '미개설');
});

test('계정 전환 전의 가져오기 응답이 새 계정의 같은 요청 키를 삭제하지 않는다', async t => {
  const store = storage();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: store });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  });
  const responses = [];
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => responses.push(resolve)));
  const first = importOperation(full);
  const previous = first.submit({});
  const key = first.pending();
  clearImports();
  const second = importOperation(full);
  assert.equal(second.pending(), undefined);
  const current = second.submit({});
  const currentKey = second.pending();
  assert.ok(currentKey && currentKey !== key);
  responses[0](Response.json({ id: '21' }, { status: 201 }));
  await previous;
  assert.equal(second.pending(), currentKey);
  responses[1](Response.json({ id: '22' }, { status: 201 }));
  assert.equal((await current).id, '22');
  assert.equal(second.pending(), undefined);
});
