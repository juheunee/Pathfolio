import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { createServer } from 'vite';

test('학생 메뉴', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: StudentMenu, screenOf } = await server.ssrLoadModule('/src/components/StudentMenu.jsx');
  const student = { role: 'STUDENT', gradeLevel: 3, currentTermCode: '2', actualPrimaryTrack: { id: '1' }, actualSecondaryTrack: { id: '2' } };
  const menu = (path, profile = student) => renderToStaticMarkup(
    h(MemoryRouter, { initialEntries: [path] }, h(StudentMenu, { profile })));
  const currents = html => [...html.matchAll(/aria-current="page"[^>]*>(?:<svg.*?<\/svg>)?([^<]+)/g)].map(m => m[1]);
  const opened = html => [...html.matchAll(/<details[^>]*open=""[^>]*><summary><svg.*?<\/svg>([^<]+)/g)].map(m => m[1]);

  await t.test('이용 횟수를 세는 화면 구분값은 상세 화면도 속한 메뉴로 묶고 서버 목록과 같음', () => {
    const paths = ['/', '/explore/departments', '/recommend', '/tracks/compare', '/track-change', '/roadmaps', '/academic',
      '/graduation', '/retake', '/courses', '/public/roadmaps', '/community', '/community/friends', '/community/friends/timetable', '/mypage'];
    const source = readFileSync(new URL('../../server/src/usage.js', import.meta.url), 'utf8');
    const server = [...source.match(/SCREENS = \{([^}]+)\}/)[1].matchAll(/^\s+"?([a-z-]+)"?:/gm)].map(m => m[1]);
    assert.deepEqual(paths.map(screenOf).sort(), server.sort());
    assert.equal(screenOf('/roadmaps/3/edit'), 'roadmaps');
    assert.equal(screenOf('/community/posts/5'), 'community');
    assert.equal(screenOf('/없는주소'), undefined);
  });

  await t.test('큰 메뉴는 6개이고 하위 메뉴가 있는 항목만 펼치는 항목으로 표시', () => {
    const html = menu('/');
    const groups = [...html.matchAll(/<summary><svg.*?<\/svg>([^<]+)/g)].map(m => m[1]);
    const links = [...html.replace(/<details.*?<\/details>/g, '').matchAll(/<\/svg>([^<]+)<\/a>/g)].map(m => m[1]);
    assert.deepEqual(groups, ['트랙 탐색', '내 로드맵', '커뮤니티']);
    assert.deepEqual(links, ['홈', '교과목', '공개 로드맵']);
  });

  for (const [path, group, label] of [
    ['/', undefined, '홈'], ['/courses', undefined, '교과목'], ['/public/roadmaps/3', undefined, '공개 로드맵'],
    ['/explore/departments', '트랙 탐색', '학과 둘러보기'], ['/tracks/CTE1', '트랙 탐색', '학과 둘러보기'],
    ['/tracks/compare', '트랙 탐색', '트랙 조합 비교'], ['/recommend', '트랙 탐색', '트랙 추천'],
    ['/track-change', '트랙 탐색', '트랙 변경'],
    ['/roadmaps', '내 로드맵', '로드맵 목록'], ['/roadmaps/3/edit', '내 로드맵', '로드맵 목록'],
    ['/academic', '내 로드맵', '학업 현황'], ['/graduation', '내 로드맵', '졸업 시뮬레이션'], ['/retake', '내 로드맵', '재수강'],
    ['/community', '커뮤니티', '게시판'], ['/community/posts/5', '커뮤니티', '게시판'],
    ['/community/friends', '커뮤니티', '친구'], ['/community/friends/8/roadmaps/2', '커뮤니티', '친구'],
    ['/community/friends/timetable', '커뮤니티', '시간표'], ['/community/friends/8/timetable', '커뮤니티', '시간표'],
  ]) await t.test(`${path} 화면은 '${label}' 하나만 현재 위치로 표시하고 속한 메뉴만 펼침`, () => {
    assert.deepEqual(currents(menu(path)), [label]);
    assert.deepEqual(opened(menu(path)), group ? [group] : []);
  });

  await t.test('졸업생 메뉴에는 트랙 변경과 재수강이, 신입생 메뉴에는 트랙 변경이 없고 나머지는 같음', () => {
    const hrefs = profile => [...menu('/', profile).matchAll(/href="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(hrefs({ role: 'ALUMNI' }), hrefs().filter(to => !['/track-change', '/retake'].includes(to)));
    assert.deepEqual(hrefs({ role: 'STUDENT', gradeLevel: 1, currentTermCode: '1' }), hrefs().filter(to => to !== '/track-change'));
    assert.equal(hrefs().length, 14);
  });

  await t.test('화면 검색칸은 학생과 관리자에게 다른 예시를 보여 줌', async () => {
    const { default: ScreenSearch } = await server.ssrLoadModule('/src/components/ScreenSearch.jsx');
    const search = profile => renderToStaticMarkup(h(MemoryRouter, null, h(ScreenSearch, { profile })));
    assert.match(search(student), /예: 트랙 비교/);
    assert.match(search({ role: 'ADMIN' }), /예: 신고 관리/);
  });
});
