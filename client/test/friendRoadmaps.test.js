import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createServer } from 'vite';
import { friendLabel, friendMapsPath, friendPage, friendRoadmapTitle, watchFriendMaps } from '../src/friendRoadmaps.js';
import { roadmapReturn } from '../src/communityApi.js';

const item = (id, visibility = 'FRIENDS') => ({
  id, title: '준비 계획 ' + id, visibility, primaryTrack: { name: '모바일' }, secondaryTrack: { name: '웹' },
  job: null, updatedAt: '2026-12-28T00:00:00Z', author: { displayName: '실명' }, ownerId: '12',
});
const page = (items, nextCursor = null) => Response.json({ items, nextCursor });
const error = status => Response.json({ error: { code: 'TEST' } }, { status });
const windowTarget = () => Object.assign(new EventTarget(), { document: new EventTarget() });
const settle = () => new Promise(resolve => setImmediate(resolve));

test('관계 ID와 서버 커서로만 조회하고 전체 공개·친구 공개 요약 이외의 정보를 버린다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => page([
    item('8'), item('7', 'ANONYMOUS'), item('6', 'PUBLIC'), item('5', 'PRIVATE'),
  ]));
  const result = await friendPage({ token: 'session' }, '81', '9');
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/api/v1/friends/81/roadmaps?limit=20&cursor=9');
  assert.equal(options.headers.Authorization, 'Bearer session');
  assert.deepEqual(result.items.map(m => m.id), ['8', '6']);
  assert.ok(!('author' in result.items[0]) && !('ownerId' in result.items[0]));
  await assert.rejects(friendPage({}, '../12'));
  assert.equal(fetch.mock.callCount(), 1);
});

test('빈 목록과 권한 회수, 추가 조회 실패를 구분하고 재조회 시 이전 카드를 폐기한다', async t => {
  const replies = [page([]), page([item('9')], '9'), page([item('9'), item('8')], '8'),
    error(503), page([item('7')]), error(404)];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const target = windowTarget();
  let result;
  const watcher = watchFriendMaps(target, {}, '81', data => { result = data; });
  t.after(watcher.stop);
  await settle();
  assert.deepEqual(result, { status: 'ready', items: [], nextCursor: null });
  await watcher.load();
  await watcher.load(result.nextCursor);
  assert.deepEqual(result.items.map(i => i.id), ['9', '8']);
  await watcher.load(result.nextCursor);
  assert.deepEqual(result, { status: 'failed', more: true });
  await watcher.load();
  assert.deepEqual(result.items.map(i => i.id), ['7']);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  target.document.hidden = true;
  target.document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(result, { status: 'loading' });
  target.document.hidden = false;
  target.document.dispatchEvent(new Event('visibilitychange'));
  target.dispatchEvent(new Event('focus'));
  t.mock.timers.tick(100);
  await settle();
  assert.deepEqual(result, { status: 'denied' });
});

test('창 복귀 때 같은 로드맵의 변경된 범위를 표시하고 비공개 전환 뒤 제거한다', async t => {
  const replies = [page([item('8')]), page([item('8', 'PUBLIC')]), page([])];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const target = windowTarget();
  let result;
  const watcher = watchFriendMaps(target, {}, '81', data => { result = data; });
  t.after(watcher.stop);
  await settle();
  assert.equal(result.items[0].visibility, 'FRIENDS');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const expected of [['PUBLIC'], []]) {
    target.dispatchEvent(new Event('focus'));
    assert.equal(result.status, 'loading');
    t.mock.timers.tick(100);
    await settle();
    assert.deepEqual(result.items.map(i => i.visibility), expected);
  }
});

test('친구·로그인 변경 뒤 늦게 도착한 목록과 401을 무시한다', async t => {
  const pending = [];
  t.mock.method(globalThis, 'fetch', (url, { signal }) =>
    new Promise(resolve => pending.push({ signal, resolve })));
  let result, expired = false;
  const start = (token, id) => watchFriendMaps(windowTarget(), {
    token, onUnauthenticated: () => { expired = true; },
  }, id, value => { result = value; });
  start('old', '81').stop();
  start('old', '82').stop();
  const current = start('new', '83');
  t.after(current.stop);
  assert.deepEqual(result.items, []);
  assert.ok(pending[0].signal.aborted && pending[1].signal.aborted);
  pending[2].resolve(page([item('3')]));
  pending[0].resolve(page([item('1')]));
  pending[1].resolve(error(401));
  await settle();
  assert.deepEqual(result.items.map(i => i.id), ['3']);
  assert.equal(expired, false);
});

test('상세와 목록은 내부 경로만 허용하고 다른 계정·관계의 이름은 복원하지 않는다', () => {
  const state = { viewerId: '1', friendshipId: '81', label: '사용자 12' };
  assert.equal(friendLabel(state, '1', '81'), '사용자 12');
  for (const label of ['가상 재학생', 'Lee Min J', '김 민수']) {
    assert.equal(friendLabel({ ...state, label: ' ' + label + ' ' }, '1', '81'), label);
    assert.equal(friendLabel({ ...state, label }, '2', '81'), null);
    assert.equal(friendLabel({ ...state, label }, '1', '82'), null);
  }
  for (const label of [null, 12, {}, ['이름'], '  ', 'A\nB', 'x'.repeat(101)]) {
    assert.equal(friendLabel({ ...state, label }, '1', '81'), null);
  }
  assert.equal(friendLabel(state, '2', '81'), null);
  assert.equal(friendLabel(state, '1', '82'), null);
  assert.equal(friendMapsPath('https://example.org'), '/community/friends');
  assert.equal(roadmapReturn(null, 'sort=RECENT').back, '/public/roadmaps?sort=RECENT');
  assert.equal(roadmapReturn({ pathname: '/community', key: 'entry', search: '' }, '').back, '/community');
});

test('관계 재확인 중이거나 삭제·오류·계정 전환으로 권한을 확인할 수 없으면 제목에서 이름을 지운다', () => {
  const selection = { viewerId: '1', friendshipId: '81', label: '가상 재학생' };
  const label = friendLabel(selection, '1', '81');
  for (const status of ['ready', 'more']) {
    assert.equal(friendRoadmapTitle(label, status), '가상 재학생님의 로드맵');
    assert.equal(friendRoadmapTitle(friendLabel(selection, '2', '81'), status), '친구의 로드맵');
  }
  for (const status of ['loading', 'failed', 'denied']) {
    assert.equal(friendRoadmapTitle(label, status), '친구의 로드맵');
  }
});

test('친구 카드와 직접 진입 화면은 공개 목록 필터 없이 상세와 친구 목록으로 연결한다', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { FriendCards } = await server.ssrLoadModule('/src/pages/FriendRoadmaps.jsx');
  const { default: Community } = await server.ssrLoadModule('/src/pages/Community.jsx');
  const render = items => renderToStaticMarkup(h(MemoryRouter, null, h(FriendCards, { page: { items }, id: '81' })));
  const { author, ownerId, ...summary } = item('7');
  const html = render([summary, { ...summary, id: '6', visibility: 'PUBLIC' }]);
  assert.match(html, /href="\/community\/friends\/81\/roadmaps\/7"/);
  assert.match(html, /친구 공개/);
  assert.match(html, /전체 공개/);
  assert.doesNotMatch(html, /가져오기|실명|탐색 조건/);
  assert.match(render([]), /이 친구가 공개한 로드맵이 아직 없어요/);
  const route = path => renderToStaticMarkup(h(MemoryRouter, { initialEntries: [path] },
    h(Routes, null, h(Route, { path: '/community/*', element: h(Community, { profile: { id: '1' } }) }))));
  assert.match(route(friendMapsPath('81')), /<h1[^>]*>친구의 로드맵</);
  assert.match(route(friendMapsPath('81') + '/7'), /href="\/community\/friends\/81\/roadmaps"/);
  assert.match(route('/community/friends/x/roadmaps'), /친구 관계가 변경/);
});

test('게시판 제목은 하나로 고정하고 내 트랙이 아닌 게시판은 트랙 둘러보기 버튼에 이름을 표시한다', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: Community } = await server.ssrLoadModule('/src/pages/Community.jsx');
  const profile = { id: '1', actualPrimaryTrack: { id: '5', name: '웹공학트랙' } };
  const board = trackId => renderToStaticMarkup(h(MemoryRouter, { initialEntries: ['/community?trackId=' + trackId] },
    h(Routes, null, h(Route, { path: '/community/*', element: h(Community, { profile }) }))));
  const pressed = html => html.match(/<div class="cm-switch".*?<\/div>/s)[0].match(/aria-pressed="true">([^<]+)/g)
    .map(text => text.split('>')[1]);
  for (const [id, name] of [['5', '웹공학트랙'], ['all', '전체 게시글'], ['9', '트랙 게시판']]) {
    assert.match(board(id), /<h1[^>]*>게시판</);
    assert.deepEqual(pressed(board(id)), [name]);
    assert.equal(board(id).includes('>트랙 둘러보기<'), id !== '9');
  }
});
