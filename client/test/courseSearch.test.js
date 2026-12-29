import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { changeFilter, courseQuery } from '../src/courseApi.js';
import { activeFilters, courseSummary, offeredSummary, statusSummary } from '../src/courseSearch.js';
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
  assert.equal(summary(web, { ...mobile, category: 'MAJOR_ELECTIVE' }).category, '트랙별 상이');
  assert.equal(summary(web, { ...mobile, recommendedYear: 3 }).year, '트랙별 상이');
  assert.equal(summary(web, { ...mobile, recommendedYear: null }).year, '트랙별 상이');
  assert.equal(summary({ ...web, recommendedYear: null }).year, undefined);
  assert.deepEqual(courseSummary({ recognitions: [], liberalCategory: 'LIBERAL_DISTRIBUTION', liberalArea: LIBERAL_AREAS[0] }),
    { category: '선택필수교양', tracks: LIBERAL_AREAS[0], year: undefined });
});

test('트랙 필터가 선택되면 해당 트랙 기준으로 이수 구분, 인정 트랙, 권장 학년을 표시한다', () => {
  const mobileElective = { trackId: '1', trackName: '모바일소프트웨어트랙', category: 'MAJOR_ELECTIVE', recommendedYear: 3 };
  const bigdata = { trackId: '3', trackName: '빅데이터트랙', category: 'MAJOR_ELECTIVE', recommendedYear: null };
  const multi = { recognitions: [mobileElective, web] };

  assert.deepEqual(courseSummary(multi), {
    category: '트랙별 상이', tracks: '모바일소프트웨어트랙 외 1개', year: '트랙별 상이',
  });
  assert.deepEqual(courseSummary(multi, '2'), {
    category: '전공필수', tracks: '웹공학트랙 외 1개', year: '2학년',
  });
  assert.deepEqual(courseSummary(multi, '1'), {
    category: '전공선택', tracks: '모바일소프트웨어트랙 외 1개', year: '3학년',
  });
  assert.deepEqual(courseSummary(multi, '999'), {
    category: '트랙별 상이', tracks: '모바일소프트웨어트랙 외 1개', year: '트랙별 상이',
  });
  assert.deepEqual(courseSummary({ recognitions: [web] }, '2'), {
    category: '전공필수', tracks: '웹공학트랙', year: '2학년',
  });
  assert.deepEqual(courseSummary({ recognitions: [mobileElective, web, bigdata] }, '3'), {
    category: '전공선택', tracks: '빅데이터트랙 외 2개', year: undefined,
  });
});

test('개설 학기 요약은 상세와 같은 표기를 쓰고 자료가 없으면 생략한다', () => {
  assert.equal(offeredSummary([]), undefined);
  assert.equal(offeredSummary(undefined), undefined);
  assert.equal(offeredSummary([{ termCode: '2', academicYear: null }]), '매년 2학기');
  assert.equal(offeredSummary([{ termCode: '2', academicYear: null, isSample: true }]), '매년 2학기 (예시)');
  assert.equal(
    offeredSummary([{ termCode: '1', academicYear: 2024 }, { termCode: '2', academicYear: 2026 }]),
    '1, 2학기 개설 기록(2024-1학기~2026-2학기)',
  );
});

test('원장 실패, 미계획, 계획 등록, 이수 완료, 재수강 가능과 제한 상태를 분리한다', () => {
  const history = { records: new Map(), eligible: new Set() };
  const planned = new Map();
  const label = () => statusSummary(courseStatus(course, history, planned), history, false, true);
  assert.equal(statusSummary({}, null, false, true), '이수 확인 불가');
  assert.equal(label(), '미계획');
  planned.set('2', '2학년 1학기');
  assert.equal(courseStatus(course, history, planned).term, '2학년 1학기');
  assert.ok(!label());
  history.records.set('2', { status: 'IN_PROGRESS' });
  assert.equal(label(), '수강 중');
  history.records.set('2', { status: 'EARNED' });
  assert.equal(label(), '이수 완료');
  history.records.set('2', { status: 'FAILED' });
  assert.equal(label(), '미이수 · 재수강 제한');
  history.eligible.add('2');
  assert.equal(label(), '재수강 가능');
});

test('칩 해제와 초기화는 검색 조건만 정리한다', () => {
  const filters = { category: 'LIBERAL_DISTRIBUTION', liberalArea: LIBERAL_AREAS[1], termCode: '2', credits: '3' };
  const cleared = changeFilter(filters, 'category', '');
  assert.deepEqual(activeFilters(cleared, []), [['credits', '3학점'], ['termCode', '2학기']]);
  assert.equal(changeFilter(filters, 'trackId', '1').liberalArea, '');
  assert.equal(courseQuery(cleared).has('liberalArea'), false);
  assert.deepEqual(activeFilters({}, []), []);
  assert.equal(courseQuery({}).toString(), 'limit=20');
});

test('닫힌 상세 필터의 값과 교양 영역, 선택한 행의 트랙 기준 요약과 권장 학년/개설 학기를 표시한다', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { Filters, CourseRow } = await server.ssrLoadModule('/src/pages/Courses.jsx');
  const filters = { category: 'LIBERAL_DISTRIBUTION', credits: '3', termCode: '1' };
  const html = renderToStaticMarkup(h(Filters, { filters, tracks: [] }));
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /상세 필터 \(2\)/);
  assert.match(html, /aria-label="3학점 해제"/);
  assert.match(html, /aria-label="1학기 해제"/);
  assert.match(html, /maxlength="50"/i);
  for (const area of LIBERAL_AREAS) assert.ok(html.split('id="course-extra" hidden')[0].includes(area));
  assert.match(html, /id="course-extra" hidden/);
  assert.match(html, /label="개설 자료 없음" disabled/);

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
  assert.match(row, /웹 설계 상세보기/);
  assert.match(row, /aria-haspopup="dialog"/);
  assert.match(row, /계획 중 · 1학년 2학기/);
  assert.match(row, /<td>전공필수<\/td>/);
  assert.match(row, /<td>웹공학트랙 외 1개<\/td>/);
  assert.match(row, /<td data-year="true">2학년<small>2026-2학기 개설<\/small><\/td>/);

  const liberalWithOffered = {
    id: '3', name: '글쓰기', code: 'LIB0001', credits: 2,
    recognitions: [], liberalCategory: 'LIBERAL_REQUIRED',
    offeredTerms: [{ termCode: '1', academicYear: 2024 }, { termCode: '2', academicYear: 2026 }],
  };
  const noYearRow = renderToStaticMarkup(h(CourseRow, { item: liberalWithOffered, status: {} }));
  assert.match(noYearRow, /<td>1, 2학기 개설 기록\(2024-1학기~2026-2학기\)<\/td>/);
  assert.doesNotMatch(noYearRow, /data-year="true"/);

  const emptyBoth = { id: '4', name: '미정 과목', code: 'LIB0002', credits: 2, recognitions: [], offeredTerms: [] };
  const emptyRow = renderToStaticMarkup(h(CourseRow, { item: emptyBoth, status: {} }));
  assert.match(emptyRow, /<td>—<\/td><td>—<\/td><td>—<\/td>/);
});
