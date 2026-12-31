import test from 'node:test';
import assert from 'node:assert/strict';
import { listQuery, mergePublic, publicError, publicFilters, publicPage, recommendLabel, sharedCard, sharedRoadmap, unavailable, visibleAuthor, watchSharedRoadmap } from '../src/publicRoadmaps.js';

const filters = new URLSearchParams('primaryTrackId=1&secondaryTrackId=2&jobId=3&authorType=ALUMNI&sort=IMPORTS&cursor=bad&query=x');

test('공개 목록은 지원하는 필터와 서버 커서만 전송한다', () => {
  assert.deepEqual(Object.fromEntries(new URLSearchParams(listQuery(filters, '12_34'))), {
    primaryTrackId: '1', secondaryTrackId: '2', jobId: '3', authorType: 'ALUMNI',
    sort: 'IMPORTS', limit: '20', cursor: '12_34',
  });
});

test('정렬 변경과 조건 초기화 시 이전 커서를 재사용하지 않는다', () => {
  const next = publicFilters(filters);
  next.set('sort', 'RECENT');
  assert.equal(new URLSearchParams(listQuery(next)).has('cursor'), false);
  assert.equal(listQuery(new URLSearchParams('sort=invalid&authorType=OTHER&jobId=-1')), 'sort=RECOMMENDED&limit=20');
});

test('익명과 친구 공개 응답에 신원 정보가 섞여도 작성자 유형만 남긴다', () => {
  const author = { id: '12', displayName: '비공개 이름', email: 'private@example.com', type: 'STUDENT' };
  for (const visibility of ['ANONYMOUS', 'PRIVATE', 'FRIENDS']) {
    assert.deepEqual(visibleAuthor({ visibility, author }), { type: 'STUDENT', displayName: null, email: null });
  }
  assert.deepEqual(visibleAuthor({ visibility: 'PUBLIC', author: { ...author, email: null } }),
    { type: 'STUDENT', displayName: '비공개 이름', email: null });
});

test('중복 ID를 합치고 비공개와 친구 공개는 목록에서 제외한다', () => {
  const item = { id: '1', visibility: 'PUBLIC' };
  const result = mergePublic([item], [item, { id: '2', visibility: 'FRIENDS' }, { id: '3', visibility: 'PRIVATE' },
    { id: '4', visibility: 'ANONYMOUS' }]);
  assert.deepEqual(result.map(x => x.id), ['1', '4']);
});

// 요청한 조건을 기록하고 미리 정한 목록을 차례로 돌려주는 fetch
function mockPages(t, ...pages) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(Object.fromEntries(new URL(url, 'http://localhost').searchParams));
    return Response.json(pages[calls.length - 1]);
  });
  return calls;
}
const found = { id: '7', visibility: 'PUBLIC' };
const pair = new URLSearchParams('primaryTrackId=1&secondaryTrackId=2&jobId=3&authorType=ALUMNI&sort=IMPORTS');

test('같은 조합이 없으면 다른 조건은 유지하고 1트랙이 같은 로드맵을 조회한다', async t => {
  const calls = mockPages(t, { items: [], nextCursor: null, totalCount: 0 }, { items: [found], nextCursor: '4_7', totalCount: 3 });
  const page = await publicPage(pair, { cursor: null }, {});
  const { secondaryTrackId, ...rest } = calls[0];
  assert.equal(secondaryTrackId, '2');
  assert.deepEqual(calls[1], rest);
  assert.deepEqual([page.items.length, page.next, page.sameFirstTrack], [1, { cursor: '4_7', sameFirstTrack: true }, true]);
  assert.equal(page.total, 3, '전체 개수는 화면에 보여 주는 대체 목록 기준');
});

test('대체 목록의 다음 쪽도 1트랙이 같은 조건으로 이어서 조회한다', async t => {
  const calls = mockPages(t, { items: [], nextCursor: null });
  const page = await publicPage(pair, { cursor: '4_7', sameFirstTrack: true }, {});
  assert.equal(calls.length, 1);
  assert.deepEqual([calls[0].secondaryTrackId, calls[0].cursor], [undefined, '4_7']);
  assert.equal(page.sameFirstTrack, true);
});

test('같은 조합이 있거나 트랙을 하나만 골랐으면 다시 조회하지 않는다', async t => {
  const calls = mockPages(t, { items: [found], nextCursor: null }, { items: [], nextCursor: null });
  assert.equal((await publicPage(pair, { cursor: null }, {})).sameFirstTrack, false);
  assert.equal((await publicPage(new URLSearchParams('primaryTrackId=1'), { cursor: null }, {})).items.length, 0);
  assert.equal(calls.length, 2);
});

test('1트랙이 같은 로드맵도 없으면 빈 목록을 돌려준다', async t => {
  const calls = mockPages(t, { items: [], nextCursor: null }, { items: [], nextCursor: null });
  assert.deepEqual((await publicPage(pair, { cursor: null }, {})).items, []);
  assert.equal(calls.length, 2);
});

test('정렬을 고르지 않으면 추천순으로 조회하고 추천만 보기는 고른 정렬과 함께 쓴다', () => {
  assert.equal(listQuery(new URLSearchParams()), 'sort=RECOMMENDED&limit=20');
  assert.equal(listQuery(new URLSearchParams(), null, 'RECENT'), 'sort=RECENT&limit=20');
  assert.equal(listQuery(new URLSearchParams('recommended=true&sort=IMPORTS')), 'recommended=true&sort=IMPORTS&limit=20');
});

test('추천 표시는 관리자가 작성한 로드맵과 학생, 졸업생 사례를 구분한다', () => {
  assert.equal(recommendLabel({ author: { type: 'ADMIN' } }), '추천 · 관리자 작성');
  for (const type of ['STUDENT', 'ALUMNI']) assert.equal(recommendLabel({ author: { type } }), '추천 · 우수 사례');
});

test('공유 카드는 원본 ID와 과목 정보를 보존하고 개인 결과와 완료 표시는 제거한다', () => {
  const card = sharedCard({ id: '7', termId: '8', kind: 'COURSE', title: '과목', credits: 3, isCompleted: true,
    resultNote: '개인 기록', completedAt: 'today', isRetake: true, gradeLetter: 'A', accountId: '123' });
  assert.deepEqual([card.id, card.termId, card.title, card.credits], ['7', '8', '과목', 3]);
  for (const field of ['isCompleted', 'resultNote', 'completedAt', 'isRetake', 'gradeLetter', 'accountId']) {
    assert.equal(field in card, false);
  }
});

test('공유 상세는 공유 전용 GET만 사용하고 응답 ID가 다르면 거부한다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '9', terms: [], milestones: [] }));
  await sharedRoadmap('9', {});
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/api/v1/shared/roadmaps/9');
  assert.equal(options.method ?? 'GET', 'GET');
  await assert.rejects(sharedRoadmap('8', {}));
  await assert.rejects(sharedRoadmap('invalid', {}));
  assert.equal(fetch.mock.callCount(), 2);
});

test('권한 없음과 없는 ID의 오류 메시지를 구분하지 않는다', () => {
  assert.equal(publicError({ status: 403 }), unavailable);
  assert.equal(publicError({ status: 404 }), unavailable);
  assert.notEqual(publicError({ status: 500 }), unavailable);
});

function detailScreen(t) {
  const target = Object.assign(new EventTarget(), { document: new EventTarget() });
  const requests = [];
  t.mock.method(globalThis, 'fetch', (url, { signal }) => new Promise(resolve => {
    requests.push({ url, signal, resolve });
  }));
  const state = { map: null, error: '' };
  const open = id => watchSharedRoadmap(id, {}, target, {
    reset() { state.map = null; state.error = ''; },
    show(map) { state.map = map; },
    fail(error) { state.error = publicError(error); },
  });
  return { target, requests, state, open };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('친구 삭제·비공개 전환 뒤 복귀하면 기존 상세를 즉시 지우고 접근 거부를 표시한다', async t => {
  const { target, requests, state, open } = detailScreen(t);
  const close = open('9');
  t.after(close);
  requests[0].resolve(Response.json({ id: '9', title: '친구 계획', terms: [], milestones: [] }));
  await settle();
  assert.equal(state.map.title, '친구 계획');
  target.dispatchEvent(new Event('focus'));
  assert.equal(state.map, null);
  requests[1].resolve(Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 }));
  await settle();
  assert.equal(state.error, unavailable);
  assert.equal(state.map, null);
});

test('숨긴 탭의 공유 상세와 계정 전환 전의 늦은 응답은 새 화면에 남지 않는다', async t => {
  const { target, requests, state, open } = detailScreen(t);
  const close = open('9');
  target.document.hidden = true;
  target.document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(requests[0].signal.aborted);
  assert.equal(requests.length, 1);
  target.document.hidden = false;
  target.document.dispatchEvent(new Event('visibilitychange'));
  close();
  assert.ok(requests[1].signal.aborted);
  t.after(open('10'));
  requests[2].resolve(Response.json({ id: '10', terms: [], milestones: [] }));
  await settle();
  for (const request of requests.slice(0, 2)) {
    request.resolve(Response.json({ id: '9', terms: [], milestones: [] }));
  }
  await settle();
  assert.equal(state.map.id, '10');
  assert.equal(state.error, '');
});
