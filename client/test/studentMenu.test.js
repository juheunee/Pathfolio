import test from 'node:test';
import assert from 'node:assert/strict';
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
  const { default: StudentMenu } = await server.ssrLoadModule('/src/components/StudentMenu.jsx');
  const menu = (path, role = 'STUDENT') => renderToStaticMarkup(
    h(MemoryRouter, { initialEntries: [path] }, h(StudentMenu, { role })));
  const currents = html => [...html.matchAll(/aria-current="page"[^>]*>(?:<span[^>]*>[^<]*<\/span>)?([^<]+)/g)].map(m => m[1]);
  const opened = html => [...html.matchAll(/<details[^>]*open=""[^>]*><summary><span[^>]*>[^<]*<\/span>([^<]+)/g)].map(m => m[1]);

  await t.test('큰 메뉴는 6개이고 하위 메뉴가 있는 항목만 펼치는 항목으로 표시', () => {
    const html = menu('/');
    const groups = [...html.matchAll(/<summary><span[^>]*>[^<]*<\/span>([^<]+)/g)].map(m => m[1]);
    const links = [...html.replace(/<details.*?<\/details>/g, '').matchAll(/<\/span>([^<]+)<\/a>/g)].map(m => m[1]);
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

  await t.test('졸업생 메뉴에는 트랙 변경과 재수강이 없고 나머지는 같음', () => {
    const hrefs = role => [...menu('/', role).matchAll(/href="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(hrefs('ALUMNI'), hrefs('STUDENT').filter(to => !['/track-change', '/retake'].includes(to)));
    assert.equal(hrefs('STUDENT').length, 14);
  });
});
