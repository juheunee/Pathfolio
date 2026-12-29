import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { changeFilter, courseQuery } from '../src/courseApi.js';
import { activeFilters, courseSummary, statusSummary } from '../src/courseSearch.js';
import { courseStatus } from '../src/courseStatus.js';
import { LIBERAL_AREAS } from '../src/trackInfo.js';

const web = { trackName: '웹공학트랙', category: 'MAJOR_REQUIRED', recommendedYear: 2 };
const mobile = { ...web, trackName: '모바일트랙' };
const course = { id: '2', name: '웹 설계', code: 'ABC0001', credits: 3, recognitions: [web, mobile] };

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

test('원장 실패, 미계획, 계획 등록, 재수강 가능과 제한 상태를 분리한다', () => {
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
  assert.equal(label(), '이수 완료 · 재수강 제한');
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

test('닫힌 상세 필터의 값과 교양 영역, 선택한 행의 상세 버튼을 표시한다', async t => {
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
  const row = renderToStaticMarkup(h(CourseRow, { item: course, selected: true, status: { term: '1학년 2학기' } }));
  assert.match(row, /data-selected="true"/);
  assert.match(row, /웹 설계 상세보기/);
  assert.match(row, /aria-haspopup="dialog"/);
  assert.match(row, /계획 중 · 1학년 2학기/);
});
