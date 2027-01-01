import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { changeFilter, courseQuery, targetRoadmap } from '../src/courseApi.js';
import { courseSummary, offeredSummary, statusSummary } from '../src/courseSearch.js';
import { courseStatus } from '../src/courseStatus.js';
import { LIBERAL_AREAS } from '../src/trackInfo.js';

const web = { trackId: '2', trackName: '웹공학트랙', category: 'MAJOR_REQUIRED', recommendedYear: 2 };
const mobile = { ...web, trackId: '1', trackName: '모바일소프트웨어트랙' };
const course = {
  id: '2', name: '웹 설계', code: 'ABC0001', credits: 3, recognitions: [web, mobile],
  offeredTerms: [{ termCode: '2', academicYear: 2026 }],
};

test('공통 권장 학년과 이수 구분만 대표로 표시하고 트랙별 차이와 누락을 구별한다', () => {
  const summary = (...recognitions) => courseSummary({ recognitions });
  assert.deepEqual(summary(web, mobile), { tracks: '웹공학트랙 외 1개', category: '전공필수', year: '2학년' });
  assert.equal(summary(web).tracks, '웹공학트랙');
  assert.equal(summary(web, { ...mobile, category: 'MAJOR_ELECTIVE' }).category, '트랙마다 다름');
  assert.equal(summary(web, { ...mobile, recommendedYear: 3 }).year, '트랙마다 다름');
  assert.equal(summary(web, { ...mobile, recommendedYear: null }).year, '트랙마다 다름');
  assert.equal(summary({ ...web, recommendedYear: null }).year, undefined);
  assert.deepEqual(courseSummary({ recognitions: [], liberalCategory: 'LIBERAL_DISTRIBUTION', liberalArea: LIBERAL_AREAS[0] }),
    { category: '선택필수교양', tracks: LIBERAL_AREAS[0], year: undefined });
});

test('트랙 필터가 선택되면 해당 트랙 기준으로 이수 구분, 인정 트랙, 권장 학년을 표시한다', () => {
  const mobileElective = { trackId: '1', trackName: '모바일소프트웨어트랙', category: 'MAJOR_ELECTIVE', recommendedYear: 3 };
  const bigdata = { trackId: '3', trackName: '빅데이터트랙', category: 'MAJOR_ELECTIVE', recommendedYear: null };
  const multi = { recognitions: [mobileElective, web] };

  assert.deepEqual(courseSummary(multi), {
    category: '트랙마다 다름', tracks: '모바일소프트웨어트랙 외 1개', year: '트랙마다 다름',
  });
  assert.deepEqual(courseSummary(multi, '2'), {
    category: '전공필수', tracks: '웹공학트랙 외 1개', year: '2학년',
  });
  assert.deepEqual(courseSummary(multi, '1'), {
    category: '전공선택', tracks: '모바일소프트웨어트랙 외 1개', year: '3학년',
  });
  assert.deepEqual(courseSummary(multi, '999'), {
    category: '트랙마다 다름', tracks: '모바일소프트웨어트랙 외 1개', year: '트랙마다 다름',
  });
  assert.deepEqual(courseSummary({ recognitions: [web] }, '2'), {
    category: '전공필수', tracks: '웹공학트랙', year: '2학년',
  });
  assert.deepEqual(courseSummary({ recognitions: [mobileElective, web, bigdata] }, '3'), {
    category: '전공선택', tracks: '빅데이터트랙 외 2개', year: undefined,
  });
});

test('개설 학기 요약은 기간을 빼고 학기만 표시하며 자료가 없으면 생략한다', () => {
  assert.equal(offeredSummary([]), undefined);
  assert.equal(offeredSummary(undefined), undefined);
  assert.equal(offeredSummary([{ termCode: '2', academicYear: null }]), '매년 2학기');
  assert.equal(offeredSummary([{ termCode: '2', academicYear: null, isSample: true }]), '매년 2학기 (예시)');
  assert.equal(
    offeredSummary([{ termCode: '1', academicYear: 2024 }, { termCode: '2', academicYear: 2026 }]),
    '1, 2학기',
  );
});

test('이수 기록 조회 실패, 기록 없음, 계획 등록, 이수 완료, 재수강 가능과 제한 상태를 분리한다', () => {
  const history = { records: new Map(), eligible: new Set() };
  const planned = new Map();
  const label = () => statusSummary(courseStatus(course, history, planned), history, false);
  assert.equal(statusSummary({}, null, false), '확인 불가');
  assert.ok(!statusSummary({}, null, true), '불러오는 동안에는 빈칸');
  assert.ok(!label());
  planned.set('2', '2학년 1학기');
  assert.equal(courseStatus(course, history, planned).term, '2학년 1학기');
  assert.ok(!label());
  history.records.set('2', { status: 'IN_PROGRESS' });
  assert.equal(label(), '수강 중');
  history.records.set('2', { status: 'EARNED' });
  assert.equal(label(), '이수 완료');
  history.records.set('2', { status: 'FAILED' });
  assert.equal(label(), '미이수');
  assert.equal(courseStatus(course, history, new Map()).reason, '재수강할 수 없는 과목이에요.');
  history.eligible.add('2');
  assert.equal(label(), '재수강 가능');
});

test('과목을 넣을 로드맵은 고른 로드맵, 대표 로드맵 순서로 정한다', () => {
  const maps = [{ id: '1' }, { id: '2', isRepresentative: true }, { id: '3' }];
  assert.equal(targetRoadmap(maps, '3').id, '3');
  assert.equal(targetRoadmap(maps, '9').id, '2');
  assert.equal(targetRoadmap([{ id: '1' }], null).id, '1');
  assert.equal(targetRoadmap([], null), undefined);
  assert.equal(targetRoadmap(undefined, null), undefined);
});

test('이수 구분을 풀면 교양 영역도 함께 풀리고 조건이 없으면 전체를 조회한다', () => {
  const filters = { category: 'LIBERAL_DISTRIBUTION', liberalArea: LIBERAL_AREAS[1], termCode: '2', credits: '3' };
  const cleared = changeFilter(filters, 'category', '');
  assert.deepEqual(Object.fromEntries(courseQuery(cleared)), { limit: '20', credits: '3', termCode: '2' });
  assert.equal(changeFilter(filters, 'trackId', '1').liberalArea, '');
  assert.equal(courseQuery({}).toString(), 'limit=20');
});

test('교양 영역 조건과 초기화 버튼, 선택한 행의 트랙 기준 요약과 권장 학년/개설 학기를 표시한다', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { Filters, CourseRow } = await server.ssrLoadModule('/src/pages/Courses.jsx');
  const filters = { category: 'LIBERAL_DISTRIBUTION', credits: '3', termCode: '1' };
  const html = renderToStaticMarkup(h(Filters, { filters, tracks: [] }));
  assert.match(html, /maxlength="50"/i);
  for (const area of LIBERAL_AREAS) assert.ok(html.includes(area));
  assert.match(html, /<button type="button" class="button secondary">초기화/);
  const empty = renderToStaticMarkup(h(Filters, { filters: { query: '' }, tracks: [] }));
  assert.match(empty, /disabled=""[^>]*>초기화/);
  assert.doesNotMatch(empty, /교양 영역/);

  const multiTrackCourse = {
    ...course,
    recognitions: [
      { trackId: '1', trackName: '모바일소프트웨어트랙', category: 'MAJOR_ELECTIVE', recommendedYear: 3 },
      web,
    ],
  };
  const row = renderToStaticMarkup(h(CourseRow, {
    item: multiTrackCourse, trackId: '2', selected: true, status: { term: '1학년 2학기' },
  }));
  assert.match(row, /data-selected="true"/);
  assert.match(row, /aria-haspopup="dialog">웹 설계</);
  assert.match(row, /1학년 2학기 계획/);
  assert.match(row, /<td>전공필수<\/td>/);
  assert.match(row, /<td>웹공학트랙 외 1개<\/td>/);
  assert.match(row, /<td>2학년<\/td><td>2026-2학기 개설<\/td>/);

  const liberalWithOffered = {
    id: '3', name: '글쓰기', code: 'LIB0001', credits: 2,
    recognitions: [], liberalCategory: 'LIBERAL_REQUIRED',
    offeredTerms: [{ termCode: '1', academicYear: 2024 }, { termCode: '2', academicYear: 2026 }],
  };
  const noYearRow = renderToStaticMarkup(h(CourseRow, { item: liberalWithOffered, status: {} }));
  assert.match(noYearRow, /<td>-<\/td><td>1, 2학기<\/td>/);

  const emptyBoth = { id: '4', name: '미정 과목', code: 'LIB0002', credits: 2, recognitions: [], offeredTerms: [] };
  const emptyRow = renderToStaticMarkup(h(CourseRow, { item: emptyBoth, status: {} }));
  assert.match(emptyRow, /(<td>-<\/td>){4}/);
});
