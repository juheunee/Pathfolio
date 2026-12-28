import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createServer } from 'vite';

test('커뮤니티와 친구 관리 화면', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: Community } = await server.ssrLoadModule('/src/pages/Community.jsx');
  const { FriendRow, RequestRow } = await server.ssrLoadModule('/src/pages/Friends.jsx');
  const page = path => renderToStaticMarkup(h(MemoryRouter, { initialEntries: [path] },
    h(Routes, null, h(Route, { path: '/community/*',
      element: h(Community, { profile: { id: '1', role: 'STUDENT' } }) }))));
  const base = { id: '81', user: { id: '12', label: '사용자 12' }, requestedAt: '2026-12-26T01:00:00Z' };
  const row = (component, props) => renderToStaticMarkup(h(MemoryRouter, null,
    h('ul', null, h(component, { item: { ...base, ...props } }))));

  await t.test('기존 게시판 글쓰기와 친구 관리 링크를 함께 제공한다', () => {
    const board = page('/community');
    assert.match(board, /href="\/community\/write"/);
    assert.match(board, /href="\/community\/friends"/);
  });
  await t.test('직접 접근한 탭만 선택하고 코드 발급 전에는 코드를 표시하지 않는다', () => {
    assert.match(page('/community/friends'), /href="\/community\/friends\/timetable"/);
    assert.match(page('/community/friends/81/timetable'), /주간 시간표/);
    const received = page('/community/friends?view=received');
    assert.match(received, /aria-pressed="true">받은 요청/);
    assert.match(received, /비공개 로드맵은 볼 수 없어요.*시간표는 별도로/);
    const add = page('/community/friends?view=add');
    assert.match(add, /초대 코드 발급/);
    assert.doesNotMatch(add, /코드 복사|친구 요청<\/button>/);
  });
  await t.test('요청별로 서버가 허용한 조작만 노출한다', () => {
    const received = row(RequestRow, { canAccept: true, canReject: true });
    assert.doesNotMatch(received, /로드맵 보기/);
    assert.match(received, />수락</);
    assert.match(received, />거절</);
    assert.doesNotMatch(received, /요청 취소/);
    const sent = row(RequestRow, { canCancel: true });
    assert.match(sent, /요청 취소/);
    assert.doesNotMatch(sent, />수락<|거절/);
    assert.doesNotMatch(row(RequestRow, {}), /<button/);
  });
  await t.test('스위치 방향과 조회·비교 권한을 구분한다', () => {
    const out = row(FriendRow, { timetableSharing: {
      sharingWithFriend: true, sharedByFriend: true, canView: false, canCompare: false,
    } });
    assert.match(out, /role="switch" aria-checked="true" aria-label="사용자 12에게 내 시간표 공유"/);
    assert.match(out, /href="\/community\/friends\/81\/roadmaps"/);
    assert.match(out, /조회 불가/);
    assert.doesNotMatch(out, /비교 가능|상태 확인/);
    assert.match(out, /친구 삭제/);
    assert.doesNotMatch(out, /timetable/);
    for (const canCompare of [true, false]) {
      const item = { ...base, timetableSharing: { canView: true, canCompare, sharedByFriend: true, sharingWithFriend: canCompare } };
      const html = renderToStaticMarkup(h(MemoryRouter, null, h('ul', null, h(FriendRow, { item }))));
      assert.match(html, /href="\/community\/friends\/81\/timetable"/);
      assert.match(html, canCompare ? /시간표 비교/ : /친구 시간표/);
    }
  });
});
