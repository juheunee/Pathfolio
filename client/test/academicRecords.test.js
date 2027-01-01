import test from 'node:test';
import assert from 'node:assert/strict';
import { academicView, activityView, filterRecords, amount } from '../src/academicRecords.js';
import { getAcademicRecords, getExtracurricularRecords } from '../src/api.js';

const course = { id: '11', code: 'CTE0001', name: '컴퓨터프로그래밍', credits: 3 };
const first = { id: '1', course, takenYear: 2024, termCode: '1', recordCategory: 'MAJOR_BASIC',
  gradeLetter: 'C+', earnedCredits: 3, recognizedTrack: null, isSample: true };
const repeat = { ...first, id: '2', takenYear: 2025, termCode: 'SUMMER', gradeLetter: null, earnedCredits: 0 };
const current = { courseId: '11', earnedCredits: 3, status: 'RETAKING', retakeCount: 1 };

test('교과 내역은 재수강 성적 보존과 학점 반영 기준을 구분하고 인정 트랙을 설명한다', async t => {
  const { createServer } = await import('vite');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: CourseRecords } = await server.ssrLoadModule('/src/components/CourseRecords.jsx');
  const { rows } = academicView({ items: [first, repeat], courses: [current] });
  const html = renderToStaticMarkup(createElement(CourseRecords, { rows }));
  assert.match(html, /재수강 전 성적도 성적 기록에 남습니다/);
  assert.match(html, /과목별로 확정된 학점만 한 번 반영/);
  assert.match(html, /aria-describedby="[^"]+">인정 트랙<\/button>/);
  assert.doesNotMatch(html, /원장|원본 읽기 전용/);
});

test('공식 기록 없는 계정과 누락된 값은 구분한다', () => {
  assert.deepEqual(academicView({ items: [], courses: [] }).summary, { credits: 0, earned: 0, taking: 0, retaking: 0 });
  assert.equal(amount(null), '—');
  assert.equal(amount(0), '0');
  assert.throws(() => academicView({ items: [] }), /교과 이수 내역/);
});

test('재수강 중에는 이전 확정 학점만 한 번 집계하고 두 학기 성적을 보존한다', () => {
  const view = academicView({ items: [first, repeat], courses: [current] });
  assert.deepEqual(view.summary, { credits: 3, earned: 0, taking: 0, retaking: 1 });
  assert.deepEqual(view.rows.map(r => r.gradeLetter), [null, 'C+']);
  assert.equal(view.rows[1].current.retakeCount, 1);
  assert.equal(view.sample, true);
});

test('재수강 확정 후에도 이력 전체 학점을 합산하지 않는다', () => {
  const view = academicView({ items: [first, { ...repeat, gradeLetter: 'A0', earnedCredits: 3 }],
    courses: [{ ...current, status: 'EARNED' }] });
  assert.equal(view.summary.credits, 3);
  assert.equal(view.summary.earned, 1);
});

test('미확정 상상더학기와 미이수 F는 추가 취득으로 세지 않는다', () => {
  for (const [status, gradeLetter] of [['IN_PROGRESS', null], ['FAILED', 'F']]) {
    const view = academicView({ items: [{ ...first, termCode: 'SANGSANG', gradeLetter, earnedCredits: 0 }],
      courses: [{ ...current, status, earnedCredits: 0, retakeCount: 0 }] });
    assert.equal(view.summary.credits, 0);
    assert.equal(view.summary.taking, status === 'IN_PROGRESS' ? 1 : 0);
    assert.equal(view.rows[0].gradeLetter, gradeLetter);
  }
});

test('과목별 상태가 누락되거나 중복되면 전체 학점을 추정하지 않는다', () => {
  for (const courses of [[], [current, current], [{ ...current, status: 'UNKNOWN' }]])
    assert.equal(academicView({ items: [first], courses }).summary, null);
  assert.equal(academicView({ items: [first], courses: [{ ...current, earnedCredits: null }] }).summary.credits, null);
});

test('이름·코드와 복합 필터가 원본 및 전체 합계를 유지한다', () => {
  const { rows, summary } = academicView({ items: [first, repeat], courses: [current] });
  assert.equal(filterRecords(rows, { query: '컴퓨터' }).length, 2);
  assert.deepEqual(filterRecords(rows, { query: ' cte00 ', year: '2025', term: 'SUMMER',
    category: 'MAJOR_BASIC', status: 'RETAKING' }).map(r => r.id), ['2']);
  assert.equal(filterRecords(rows, { status: 'FAILED' }).length, 0);
  assert.equal(filterRecords(rows, {}).length, 2);
  assert.equal(summary.credits, 3);
});

test('비교과 총점·이월 학기·미확인 요건을 서버 응답 그대로 유지한다', () => {
  const recognized = { raw: 480, recognized: 400, required: null, guide: null,
    byCategory: { 직무: 480 }, terms: [{ ordinal: 1, raw: 480, recognized: 200 }, { ordinal: 2, raw: 0, recognized: 200 }] };
  const view = activityView({ items: [{ id: '9', isSample: true }], recognized });
  assert.deepEqual(view.points, recognized);
  assert.equal(view.sample, true);
  assert.throws(() => activityView({ items: [], recognized: null }), /비교과 활동 내역/);
});

test('두 원장은 로그인 토큰으로 조회하고 만료 시 인증 해제를 요청한다', async t => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    urls.push(url);
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    return Response.json({ error: { code: 'UNAUTHORIZED', message: '만료' } }, { status: 401 });
  });
  let cleared = 0;
  for (const request of [getAcademicRecords, getExtracurricularRecords])
    await assert.rejects(request('fixture', () => cleared++), { status: 401 });
  assert.equal(cleared, 2);
  assert.deepEqual(urls, ['/api/v1/me/academic-records', '/api/v1/me/extracurricular-records']);
});
