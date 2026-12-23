import test from 'node:test';
import assert from 'node:assert/strict';
import { activityPayload, programMeta, programs } from '../src/activityCards.js';
import { buildBoard, courseCredits } from '../src/roadmapBoard.js';

test('유형별 POST는 대상 하나와 학기만 전달한다', () => {
  assert.deepEqual(activityPayload('EXTRACURRICULAR', '7', '3'),
    { kind: 'EXTRACURRICULAR', termId: '7', programId: '3' });
  assert.deepEqual(activityPayload('ACADEMIC_PROGRAM', '7', '1'),
    { kind: 'ACADEMIC_PROGRAM', termId: '7', academicProgramId: '1' });
  assert.deepEqual(activityPayload('EXTERNAL', '7', '  프로젝트  '),
    { kind: 'EXTERNAL', termId: '7', customTitle: '프로젝트' });
  for (const kind of ['COURSE', 'UNKNOWN', 'ACADEMIC_PROGRAM', 'EXTRACURRICULAR']) {
    assert.throws(() => activityPayload(kind, '7', '이전 활동명'));
  }
  assert.throws(() => activityPayload('EXTERNAL', '', '활동'));
});

test('교외활동명은 공백을 제외한 양 끝과 200자 경계를 검증한다', () => {
  for (const name of ['', '  ', '가'.repeat(201)]) assert.throws(() => activityPayload('EXTERNAL', '1', name));
  for (const name of ['가', '나'.repeat(200)]) assert.equal(activityPayload('EXTERNAL', '1', name).customTitle, name);
});

test('비교과 검색 필터, 학사제도 전체 조회와 실제 ID를 보존한다', async t => {
  const paths = [];
  const items = [{ id: '3', name: '진로 탐색' }];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    paths.push(url);
    assert.equal(options.headers.Authorization, 'Bearer test');
    return Response.json({ items });
  });
  for (const kind of ['EXTRACURRICULAR', 'ACADEMIC_PROGRAM']) {
    assert.deepEqual(await programs(kind, { token: 'test' }, undefined, { query: ' A&B ', categoryId: '2' }), items);
  }
  assert.deepEqual(paths, ['/api/v1/extracurricular-programs?query=A%26B&categoryId=2', '/api/v1/academic-programs']);
});

test('빈 목록, 형식 오류, 로그인 만료, 연결 실패를 구분한다', async t => {
  let response = Response.json({ items: [] });
  let expired = false;
  t.mock.method(globalThis, 'fetch', async () => {
    if (!response) throw new Error();
    return response;
  });
  const load = () => programs('ACADEMIC_PROGRAM', { token: 'test', onUnauthenticated: () => { expired = true; } });
  assert.deepEqual(await load(), []);
  response = Response.json({ items: [null] });
  await assert.rejects(load(), /목록/);
  response = Response.json({}, { status: 401 });
  await assert.rejects(load(), { status: 401 });
  assert.ok(expired);
  response = null;
  await assert.rejects(load(), { code: 'NETWORK_ERROR' });
});

test('표시 정보가 없는 경우 단위와 임의 값은 생략하고 실제 0은 보존한다', () => {
  assert.equal(programMeta({ categoryName: '진로', points: null, offeredTerm: null }), '진로');
  assert.equal(programMeta({ categoryName: '진로', points: 0, offeredTerm: 'SUMMER', isSample: true }),
    '진로 · 0포인트 · 운영 여름 · 시연 데이터');
  assert.equal(programMeta({ programType: 'MULTI_MAJOR' }), '다전공');
  assert.equal(programMeta({ programType: 'NEW' }), 'NEW');
  assert.equal(programMeta(null), '');
});

test('계절학기의 네 종류 카드 중 교과만 계획 학점에 반영한다', () => {
  const items = ['EXTERNAL', 'EXTRACURRICULAR', 'ACADEMIC_PROGRAM', 'COURSE'].map((kind, i) =>
    ({ id: String(i + 1), kind, termId: '8', credits: i === 3 ? 3 : null, sortOrder: i }));
  const board = buildBoard([{ id: '8', termCode: 'SUMMER', planYear: 1, items }]);
  const term = board.years[0].columns.flat().find(slot => slot.code === 'SUMMER').term;
  assert.deepEqual(term.items, items);
  assert.equal(courseCredits(term.items), 3);
});

test('실제 학기 보드가 네 유형을 표시하고 비교과 등에 교과 단위를 붙이지 않는다', async t => {
  const { createServer } = await import('vite');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: Board } = await server.ssrLoadModule('/src/components/RoadmapBoard.jsx');
  const items = [
    { kind: 'COURSE', title: '교과목명', credits: 3 },
    { kind: 'EXTRACURRICULAR', title: '비교과명', programId: '3' },
    { kind: 'ACADEMIC_PROGRAM', title: '제도명', academicProgramId: '1' },
    { kind: 'EXTERNAL', customTitle: '활동명', resultNote: '기록' },
  ].map((item, i) => ({ ...item, termId: '8', id: String(i + 1) }));
  const terms = [{ id: '8', planYear: 1, termCode: '1', items }];
  const html = renderToStaticMarkup(createElement(Board, { terms, roadmapId: '1' }));
  const cards = html.match(/<li class="plan-item".*?<\/li>/g);
  assert.equal(cards.length, 4);
  cards.forEach((card, i) => {
    assert.ok(card.includes(items[i].kind));
    assert.ok(card.includes(items[i].title ?? items[i].customTitle));
    assert.doesNotMatch(card, /undefined|null|NaN/);
    if (i) assert.doesNotMatch(card, /학점/);
  });
  assert.match(cards[0], /3학점/);
  assert.match(cards[3], /기록/);
});
