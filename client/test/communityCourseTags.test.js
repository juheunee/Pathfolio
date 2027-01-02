import test from 'node:test';
import assert from 'node:assert/strict';
import { postBody, readCommunity, posts } from '../src/communityApi.js';
import {
  addCourseTag, courseTagMeta, createLatestSearch, findExactCourseByTag,
  mapCourseSearchItems, MAX_COURSE_TAGS, normalizeCourseTags,
  removeCourseTag, sameCourseTagIds, splitVisibleTags,
} from '../src/communityCourseTags.js';

const sampleCourse = (id, code, name, extra = {}) => ({
  id: String(id), code, name, credits: 3, recognitions: [], ...extra,
});

test('교과목 검색 결과를 변환하고 전공·교양 부가 정보를 정리한다', () => {
  const major = sampleCourse('10', 'CTE0001', '컴퓨터프로그래밍', {
    recognitions: [
      { trackId: '1', trackName: '모바일소프트웨어트랙', category: 'MAJOR_BASIC' },
      { trackId: '2', trackName: '웹공학트랙', category: 'MAJOR_BASIC' },
    ],
  });
  const liberal = sampleCourse('20', 'GEN0926', '사고와표현', {
    credits: 2, liberalCategory: 'LIBERAL_REQUIRED', liberalArea: null,
  });
  const items = mapCourseSearchItems({ items: [major, major, liberal, { id: 'bad', name: '무효' }] });
  assert.equal(items.length, 2);
  assert.equal(items[0].id, '10');
  assert.equal(items[0].meta, 'CTE0001 / 3학점 / 전공기초 / 모바일소프트웨어트랙 외 1개');
  assert.equal(courseTagMeta(liberal), 'GEN0926 / 2학점 / 교양필수');
  assert.throws(() => mapCourseSearchItems({}), /응답/);
});

test('교과목 선택·해제는 ID 기준 중복을 막고 최대 5개 제한과 선택 순서를 유지한다', () => {
  let selected = [];
  for (let i = 1; i <= MAX_COURSE_TAGS; i++) {
    const res = addCourseTag(selected, sampleCourse(String(i * 10), `C00${i}`, `과목${i}`));
    assert.equal(res.error, '');
    selected = res.items;
  }
  assert.deepEqual(selected.map(t => t.id), ['10', '20', '30', '40', '50']);

  // 동일 ID 중복 차단(숫자·문자열 모두 동일 ID로 판정)
  const dup = addCourseTag(selected, sampleCourse(20, 'C999', '다른 이름'));
  assert.match(dup.error, /이미 선택/);
  assert.equal(dup.items, selected);

  // 최대 5개 초과 차단
  const over = addCourseTag(selected, sampleCourse('60', 'C006', '과목6'));
  assert.match(over.error, /최대 5개/);
  assert.equal(over.items.length, 5);

  // 개별 해제 후 순서 유지 및 재선택 가능
  selected = removeCourseTag(selected, '20');
  assert.deepEqual(selected.map(t => t.id), ['10', '30', '40', '50']);
  const readded = addCourseTag(selected, sampleCourse('20', 'C002', '과목2'));
  assert.equal(readded.error, '');
  assert.deepEqual(readded.items.map(t => t.id), ['10', '30', '40', '50', '20']);
});

test('기존 courseTags 정규화, 빈 응답·이전 응답 호환, 목록 축약(+N)을 처리한다', () => {
  assert.deepEqual(normalizeCourseTags(undefined), []);
  assert.deepEqual(normalizeCourseTags(null), []);
  assert.deepEqual(normalizeCourseTags([]), []);

  const raw = [
    { id: '1', code: 'A1', name: '과목1', credits: 3 },
    { id: '2', code: 'A2', name: '과목2', credits: 3 },
    { id: '3', code: 'A3', name: '과목3', credits: 3 },
    { id: '4', code: 'A4', name: '과목4', credits: 2 },
    { id: '2', code: 'A2', name: '중복', credits: 3 },
  ];
  const normalized = normalizeCourseTags(raw);
  assert.deepEqual(normalized.map(t => t.id), ['1', '2', '3', '4']);
  assert.equal(sameCourseTagIds(normalized, [...normalized]), true);
  assert.equal(sameCourseTagIds(normalized, [...normalized].reverse()), false);

  const split = splitVisibleTags(normalized, 3);
  assert.deepEqual(split.visible.map(t => t.id), ['1', '2', '3']);
  assert.equal(split.hiddenCount, 1);
});

test('postBody는 등록·수정에서 courseIds 생략(유지), 빈 배열(전체 제거), 순서 유지와 유효성을 구분한다', () => {
  const base = { trackId: '1', category: 'ACADEMIC', title: '제목', content: '본문', relatedTrackId: '' };

  // 등록: 빈 courseIds는 생략, 선택한 경우 순서대로 포함
  assert.equal('courseIds' in postBody({ ...base, courseIds: [] }, false), false);
  assert.deepEqual(postBody({ ...base, courseIds: ['30', '10'] }, false).courseIds, ['30', '10']);

  // 수정 1) 태그 변경 없음 -> courseIds 생략 (기존 태그 유지)
  assert.equal('courseIds' in postBody({ ...base, courseIds: undefined }, true), false);
  // 수정 2) 일부 제거·추가 -> 새 순서 배열 전달
  assert.deepEqual(postBody({ ...base, courseIds: ['10', '40'] }, true).courseIds, ['10', '40']);
  // 수정 3) 전체 제거 -> 빈 배열 전달
  assert.deepEqual(postBody({ ...base, courseIds: [] }, true).courseIds, []);

  // 유효성 위반 차단
  assert.throws(() => postBody({ ...base, courseIds: ['1', '1'] }, false), /한 번만/);
  assert.throws(() => postBody({ ...base, courseIds: ['1', '2', '3', '4', '5', '6'] }, false), /최대 5개/);
  assert.throws(() => postBody({ ...base, courseIds: ['bad'] }, true), /올바르지 않은/);
});

test('이전 응답에 courseTags가 없어도 게시글 조회 파싱이 실패하지 않는다', async t => {
  const legacyPost = {
    id: '41', track: { id: '1', name: '모바일' }, relatedTrack: null,
    category: 'ACADEMIC', title: '기존 글', content: '내용', commentCount: 0,
    author: { displayName: '익명', affiliation: '웹공학트랙' }, isMine: false, canEdit: false, canDelete: false,
    createdAt: '2026-12-23T07:00:00.000Z', updatedAt: '2026-12-23T07:00:00.000Z',
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json(legacyPost));
  const detail = await readCommunity(posts + '/41', {});
  assert.deepEqual(normalizeCourseTags(detail.courseTags), []);
});

test('검색 요청 순서가 역전되어도 이전 검색 결과가 최신 결과를 덮어쓰지 않는다', async () => {
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const search = createLatestSearch(async (_auth, { query }) => {
    if (query === '컴퓨터') return first.promise;
    return second.promise;
  });

  const p1 = search.run({}, '컴퓨터');
  const p2 = search.run({}, '웹');

  second.resolve({ items: [sampleCourse('22', 'V024005', '웹프레임워크1')] });
  const r2 = await p2;
  assert.equal(r2.stale, false);
  assert.deepEqual(r2.items.map(c => c.id), ['22']);

  first.resolve({ items: [sampleCourse('11', 'CTE0001', '컴퓨터프로그래밍')] });
  const r1 = await p1;
  assert.equal(r1.stale, true);
});

test('교과목 상세 조회는 코드가 아닌 실제 course.id로 일치하는 과목을 찾는다', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(url);
    if (url.includes('query=CTE0001') && !url.includes('cursor=')) {
      return Response.json({
        items: [sampleCourse('101', 'CTE0001', '다른 분반')],
        nextCursor: '101',
      });
    }
    return Response.json({
      items: [sampleCourse('372', 'CTE0001', '컴퓨터프로그래밍')],
      nextCursor: null,
    });
  });

  const found = await findExactCourseByTag({ token: 'tok' }, { id: '372', code: 'CTE0001', name: '컴퓨터프로그래밍' });
  assert.equal(found?.id, '372');
  assert.equal(calls.length, 2);
});

test('CourseTagPicker SSR: 선택 카운터, 태그 해제 버튼의 접근 가능한 이름, 최대 5개 안내를 표시한다', async t => {
  const { createServer } = await import('vite');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: CourseTagPicker } = await server.ssrLoadModule('/src/components/CourseTagPicker.jsx');

  const emptyHtml = renderToStaticMarkup(createElement(CourseTagPicker, {
    auth: { token: 't' }, value: [], onChange: () => {},
  }));
  assert.match(emptyHtml, /관련 교과목<\/button>.*\(선택\)/);
  assert.match(emptyHtml, /0 \/ 5/);
  assert.doesNotMatch(emptyHtml, /교과목은 5개까지 넣을 수 있어요/);

  const five = [1, 2, 3, 4, 5].map(n => ({ id: String(n), code: `C00${n}`, name: `과목${n}`, credits: 3 }));
  const fullHtml = renderToStaticMarkup(createElement(CourseTagPicker, {
    auth: { token: 't' }, value: five, onChange: () => {},
  }));
  assert.match(fullHtml, /5 \/ 5/);
  assert.equal(fullHtml.match(/class="cm-selected-courses"/g)?.length, 1);
  assert.deepEqual([...fullHtml.matchAll(/<strong>([^<]+)<\/strong>/g)].map(match => match[1]), five.map(tag => tag.name));
  assert.match(fullHtml, /aria-label="과목1 선택 해제"/);
  assert.match(fullHtml, /교과목은 5개까지 넣을 수 있어요/);
});
