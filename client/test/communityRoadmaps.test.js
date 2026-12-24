import test from 'node:test';
import assert from 'node:assert/strict';
import { caseItems, emptyFeed, loadLatest, posts, readCommunity, roadmapPath } from '../src/communityApi.js';

const featured = roadmapPath('2', '1', 'recommended');
const item = { id: '7', visibility: 'ANONYMOUS', isRecommended: true, author: { type: 'ALUMNI', displayName: 'hidden' } };
const result = items => Response.json({ items });

test('현재 게시판과 관련 트랙만 전달하며 전체 게시판에는 기본 소속을 넣지 않는다', () => {
  assert.equal(featured, '/public/roadmaps?primaryTrackId=2&secondaryTrackId=1&recommended=true');
  assert.equal(roadmapPath('all', '', 'recommended'), '/public/roadmaps?recommended=true');
  assert.equal(roadmapPath('6', '', 'alumni'), '/public/roadmaps?primaryTrackId=6&authorType=ALUMNI');
  assert.equal(roadmapPath('2', '1'), '/public/roadmaps?primaryTrackId=2&secondaryTrackId=1');
});

test('같은 조합이 있으면 한 번만 조회하며 익명 이름을 표시하지 않는다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => result([item]));
  const page = await readCommunity(featured, {});
  assert.equal(page.sameFirstTrack, false);
  assert.equal(page.items[0].author.displayName, null);
  assert.equal(fetch.mock.callCount(), 1);
});

test('빈 조합은 두 번째 트랙만 제거하고 추천순, 건수, 작성자 조건을 유지한다', async t => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    return result(url.includes('secondaryTrackId') ? [] : [item]);
  });
  for (const kind of ['recommended', 'alumni']) {
    const page = await readCommunity(roadmapPath('6', '1', kind), {});
    assert.equal(page.sameFirstTrack, true);
    assert.equal(page.items[0].id, '7');
    assert.deepEqual(urls.splice(0), ['1', ''].map(id =>
      '/api/v1' + roadmapPath('6', id, kind) + '&sort=RECOMMENDED&limit=3'));
  }
});

test('추천은 서버 지정만 사용하고 졸업생에서는 중복을 제외한다', () => {
  const other = { ...item, id: '8', isRecommended: false, importCount: 99 };
  assert.deepEqual(caseItems([item, other]), [item]);
  assert.deepEqual(caseItems([item, other], [item]), [other]);
  assert.deepEqual(caseItems([item], [item]), []);
});

test('성공한 첫 페이지에서 검색·카테고리 조건이 없을 때만 빈 게시판 후보로 본다', () => {
  const page = { items: [] };
  for (const query of ['query=abc', 'category=FREE', 'cursor=4'])
    assert.equal(emptyFeed(page, new URLSearchParams(query)), false);
  assert.equal(emptyFeed(undefined, new URLSearchParams()), false);
  assert.equal(emptyFeed({ items: [item] }, new URLSearchParams()), false);
  assert.equal(emptyFeed(page, new URLSearchParams('relatedTrackId=2')), true);
});

test('추천 오류는 대체 조회 없이 피드와 별도 처리한다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    url.includes('/public/') ? Response.json({}, { status: 503 }) : result([]));
  const [maps, feed] = await Promise.allSettled([readCommunity(featured, {}), readCommunity(posts, {})]);
  assert.equal(maps.status, 'rejected');
  assert.deepEqual(feed.value.items, []);
  assert.equal(fetch.mock.callCount(), 2);
});

test('이전 조합의 늦은 빈 응답은 대체 조회도 화면 갱신도 하지 않는다', async t => {
  const slow = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    url.includes('secondaryTrackId') ? slow.promise : result([item]));
  const seen = [];
  const controller = new AbortController();
  const old = loadLatest(featured, {}, controller.signal, value => seen.push(value));
  controller.abort();
  await loadLatest(roadmapPath('all', '', 'recommended'), {}, new AbortController().signal, value => seen.push(value));
  slow.resolve(result([]));
  await old;
  assert.equal(seen.length, 1);
  assert.equal(seen[0].data.items[0].id, '7');
  assert.equal(fetch.mock.callCount(), 2);
});
