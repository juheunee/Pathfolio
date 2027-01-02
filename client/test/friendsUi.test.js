import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createServer } from 'vite';

test('커뮤니티와 친구 화면', async t => {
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

  await t.test('게시판에서 글쓰기로 이동한다', () => {
    assert.match(page('/community'), /href="\/community\/write"/);
  });
  await t.test('직접 접근한 탭만 선택하고 코드 발급 전에는 코드를 표시하지 않는다', () => {
    assert.match(page('/community/friends/81/timetable'), /← 친구<[\s\S]*<h1[^>]*>시간표</);
    assert.doesNotMatch(page('/community/friends/timetable'), /← 친구/);
    const received = page('/community/friends?view=received');
    assert.match(received, /aria-pressed="true">받은 요청/);
    const add = page('/community/friends?view=add');
    assert.match(add, /코드 발급/);
    // 친구 추가 화면은 자기 이름을 제목으로 쓰고, 같은 이름의 버튼과 목록 탭 대신 돌아가는 링크만 둠
    assert.match(add, /href="\/community\/friends"[^>]*>← 친구<[\s\S]*<h1[^>]*>친구 추가</);
    assert.doesNotMatch(add, />친구 추가<\/button>|받은 요청/);
    assert.doesNotMatch(add, />복사<|친구 요청<\/button>/);
  });
  await t.test('요청별로 서버가 허용한 조작만 노출한다', () => {
    const received = row(RequestRow, { canAccept: true, canReject: true });
    assert.doesNotMatch(received, /로드맵 보기/);
    assert.match(received, /사용자 12/);
    assert.match(received, />수락</);
    assert.match(received, />거절</);
    assert.doesNotMatch(received, /요청 취소/);
    const sent = row(RequestRow, { canCancel: true });
    assert.match(sent, /사용자 12/);
    assert.match(sent, /요청 취소/);
    assert.doesNotMatch(sent, />수락<|거절/);
    assert.doesNotMatch(row(RequestRow, {}), /<button/);
  });
  await t.test('수락한 친구의 이름은 화면과 접근성 문구에만 쓰고 링크는 관계 ID로 만든다', () => {
    const html = row(FriendRow, { user: { id: '12', label: '가상 재학생' },
      timetableSharing: { canView: true, canCompare: true, sharingWithFriend: true, sharedByFriend: true } });
    assert.match(html, /<strong>가상 재학생<\/strong>/);
    assert.match(html, /가상 재학생님의 로드맵 보기/);
    assert.match(html, /가상 재학생님과 시간표 비교/);
    assert.match(html, /가상 재학생 친구 삭제/);
    assert.match(html, /href="\/community\/friends\/81\/roadmaps"/);
  });
  await t.test('스위치 방향과 조회·비교 권한을 구분한다', () => {
    const out = row(FriendRow, { timetableSharing: {
      sharingWithFriend: true, sharedByFriend: true, canView: false, canCompare: false,
    } });
    assert.match(out, /role="switch" aria-checked="true" aria-label="사용자 12에게 내 시간표 공유"/);
    assert.match(out, /href="\/community\/friends\/81\/roadmaps"/);
    assert.match(out, /지금은 시간표를 비교할 수 없어요/);
    assert.doesNotMatch(out, /비교 가능|상태 확인/);
    assert.match(out, /aria-label="사용자 12 친구 삭제"[^>]*>삭제</);
    assert.doesNotMatch(out, /timetable/);
    for (const canCompare of [true, false]) {
      const item = { ...base, timetableSharing: { canView: true, canCompare, sharedByFriend: true, sharingWithFriend: canCompare } };
      const html = renderToStaticMarkup(h(MemoryRouter, null, h('ul', null, h(FriendRow, { item }))));
      assert.match(html, /href="\/community\/friends\/81\/timetable"/);
      assert.match(html, canCompare ? /시간표 비교/ : /시간표 보기/);
    }
  });
  await t.test('네 가지 시간표 공유 상태를 배지로 구분하고 비교할 수 없을 때만 안내한다', () => {
    const cases = [
      [{ sharingWithFriend: false, sharedByFriend: false, canView: false, canCompare: false }, '시간표 비공개', '서로 시간표를 공유하면'],
      [{ sharingWithFriend: true, sharedByFriend: false, canView: false, canCompare: false }, '내 시간표만 공유 중', '친구가 시간표를 공유하면'],
      [{ sharingWithFriend: false, sharedByFriend: true, canView: true, canCompare: false }, '친구 시간표만 공유 중', '내 시간표도 공유하면'],
      [{ sharingWithFriend: true, sharedByFriend: true, canView: true, canCompare: true }, '시간표 서로 공유 중', null],
    ];
    for (const [timetableSharing, badge, hint] of cases) {
      const html = row(FriendRow, { timetableSharing });
      assert.match(html, new RegExp('>' + badge + '<'));
      if (hint) assert.match(html, new RegExp(hint));
      else assert.doesNotMatch(html, /role="tooltip"/);
    }
  });
  await t.test('시간표 비교 보드는 공통 공강·함께 듣는 수업·겹치는 다른 수업·빈 시간표를 구분한다', async () => {
    const { Board } = await server.ssrLoadModule('/src/pages/Timetable.jsx');
    const { commonGaps } = await server.ssrLoadModule('/src/timetable.js');
    const mine = {
      academicYear: 2026, termCode: '2', coverage: 'COMPLETE', isSample: true,
      items: [
        { courseId: '1', courseCode: 'GEN0736', courseName: '철학의 이해', sectionId: '1', sectionNo: '01',
          times: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:15' }] },
        { courseId: '2', courseCode: 'GEN0738', courseName: '영어로 읽는 세계문학', sectionId: '2', sectionNo: '01',
          times: [{ dayOfWeek: 2, startTime: '10:00', endTime: '10:50' }] },
        { courseId: '3', courseCode: 'V020019', courseName: '컴퓨터비젼', sectionId: '7', sectionNo: '01',
          times: [{ dayOfWeek: 1, startTime: '13:30', endTime: '14:45' }] },
      ],
    };
    const friend = {
      academicYear: 2026, termCode: '2', coverage: 'COMPLETE', isSample: true,
      items: [
        { courseId: '1', courseCode: 'GEN0736', courseName: '철학의 이해', sectionId: '1', sectionNo: '01',
          times: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:15' }] },
        { courseId: '2', courseCode: 'GEN0738', courseName: '영어로 읽는 세계문학', sectionId: '3', sectionNo: '02',
          times: [{ dayOfWeek: 2, startTime: '13:00', endTime: '13:50' }] },
        { courseId: '4', courseCode: 'GEN0924', courseName: '한성 이마기난스', sectionId: '8', sectionNo: '01',
          times: [{ dayOfWeek: 1, startTime: '13:30', endTime: '14:45' }] },
      ],
    };
    const access = { sharingWithFriend: true, sharedByFriend: true, canView: true, canCompare: true };
    const result = commonGaps(mine, friend, access);
    const overlay = renderToStaticMarkup(h(Board, {
      mine, friend, access, result, view: { mode: 'overlay' }, setView: () => {}, peerLabel: 'Lee Min J',
    }));
    assert.match(overlay, /class="is-best"/);
    assert.match(overlay, /Lee Min J님의 수업/);
    assert.match(overlay, /함께 듣는 수업/);
    assert.match(overlay, /다른 분반/);
    assert.match(overlay, /GEN0738 나 01분반 \/ 친구 02분반/);
    assert.equal(overlay.match(/aria-label="함께 듣는 수업[^"]*GEN0736 01분반/g)?.length, 1);
    assert.match(overlay, /aria-label="내 수업, 컴퓨터비젼, V020019 01분반[^"]*같은 시간에 겹침/);
    assert.match(overlay, /aria-label="친구 수업, 한성 이마기난스, GEN0924 01분반[^"]*같은 시간에 겹침/);
    assert.match(overlay, /top:60px;height:50px/);
    assert.match(overlay, /class="tt-sec"><span>GEN0738<\/span><b>02분반<\/b>/);
    assert.match(overlay, /data-overlap="true"/);
    assert.match(overlay, /30분 이상의 시간/);

    const side = renderToStaticMarkup(h(Board, {
      mine, friend, access, result, view: { mode: 'side' }, setView: () => {}, peerLabel: 'Lee Min J',
    }));
    assert.match(side, /내 시간표/);
    assert.match(side, /Lee Min J님의 시간표/);
    assert.match(side, /3과목/);
    assert.match(overlay, /class="tt-owner"/);
    assert.doesNotMatch(side, /class="tt-owner"/);

    const emptyBoard = renderToStaticMarkup(h(Board, {
      mine: { academicYear: 2026, termCode: '2', coverage: 'EMPTY', isSample: true, items: [] },
      friend: null, access: null, result: null, view: { mode: 'mine' }, setView: () => {},
    }));
    assert.match(emptyBoard, /등록된 수업이 없어요/);

  });
});
