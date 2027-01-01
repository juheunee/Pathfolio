import test from 'node:test';
import assert from 'node:assert/strict';
import { creditBar, graduationSummary, representativeOf } from '../src/homeSummary.js';

test('대표 로드맵만 홈 요약에 쓰고, 없으면 첫 로드맵으로 대신하지 않는다', () => {
  assert.equal(representativeOf([{ id: '3', isRepresentative: false }, { id: '5', isRepresentative: true }]).id, '5');
  assert.equal(representativeOf([{ id: '3', isRepresentative: false }]), null);
  assert.equal(representativeOf(undefined), null);
});

test('졸업 요약은 서버 판정값과 총학점 행만 옮긴다', () => {
  const sim = { basis: {}, eligibleActual: false, eligibleWithPlan: false,
    requirements: [{ key: 'TOTAL_CREDITS', actual: 85, withPlan: 91, required: 130 }], missingCredits: [{}, {}] };
  assert.deepEqual(graduationSummary(sim), { verdict: '졸업 불가', actual: 85, withPlan: 91, required: 130, missing: 2 });
  assert.equal(graduationSummary({ ...sim, eligibleWithPlan: true }).verdict, '계획대로면 졸업 가능');
  assert.equal(graduationSummary({ ...sim, eligibleActual: true }).verdict, '졸업 가능');
  assert.equal(graduationSummary({ ...sim, basis: null, eligibleActual: true }).verdict, '판단 보류');
  assert.equal(graduationSummary(null), null);
});

test('진행률 막대는 취득과 남은 계획을 나누고 100%를 넘지 않으며, 졸업 요건을 모르면 없음', () => {
  assert.deepEqual(creditBar({ actual: 65, withPlan: 91, required: 130 }), { earned: 50, planned: 20 });
  assert.deepEqual(creditBar({ actual: 0, withPlan: 0, required: 130 }), { earned: 0, planned: 0 });
  assert.deepEqual(creditBar({ actual: 117, withPlan: 140, required: 130 }), { earned: 90, planned: 10 });
  assert.deepEqual(creditBar({ actual: 133, withPlan: 136, required: 130 }), { earned: 100, planned: 0 });
  assert.equal(creditBar({ actual: 85, withPlan: 91, required: null }), null);
});

test('졸업생 홈: 졸업 후 목표는 연차, 정렬 순서대로', async () => {
  const { careerGoals } = await import('../src/homeSummary.js');
  const goals = careerGoals([
    { id: '3', yearAfterGraduation: 2, sortOrder: 0, title: 'C' },
    { id: '2', yearAfterGraduation: 1, sortOrder: 1, title: 'B' },
    { id: '1', yearAfterGraduation: 1, sortOrder: 0, title: 'A' },
  ]);
  assert.deepEqual(goals.map(g => g.title), ['A', 'B', 'C']);
  assert.deepEqual(careerGoals(undefined), []);
});

test('졸업생 홈: 후배가 볼 수 있는 범위는 전체·익명 공개뿐이라고 안내', async () => {
  const { shareHint } = await import('../src/homeSummary.js');
  assert.match(shareHint('PUBLIC'), /후배들이/);
  assert.match(shareHint('ANONYMOUS'), /후배들이/);
  assert.match(shareHint('FRIENDS'), /친구만/);
  assert.match(shareHint('PRIVATE'), /나만/);
});

test('졸업생 홈: 사례 링크는 내 1트랙 졸업생 공개 로드맵, 1트랙이 없으면 졸업생만', async () => {
  const { alumniCasesLink } = await import('../src/homeSummary.js');
  assert.equal(alumniCasesLink({ actualPrimaryTrack: { id: '21', name: '모바일소프트웨어트랙' } }), '/public/roadmaps?primaryTrackId=21&authorType=ALUMNI');
  assert.equal(alumniCasesLink({ actualPrimaryTrack: null }), '/public/roadmaps?authorType=ALUMNI');
});

// 주소별로 정해 둔 응답을 돌려주는 가짜 서버
const serve = (t, routes) => t.mock.method(globalThis, 'fetch', async url => {
  const path = String(url).split('/api/v1')[1];
  const key = Object.keys(routes).find(route => path.startsWith(route));
  const body = routes[key];
  return body ? Response.json(body) : Response.json({ error: { code: 'INTERNAL', message: '서버 오류가 발생했습니다.' } }, { status: 500 });
});

test('홈 대표 로드맵: 로드맵이 없는 계정과 대표만 없는 계정을 구분', async t => {
  const { loadMainRoadmap } = await import('../src/homeSummary.js');
  serve(t, { '/me/roadmaps': { items: [] } });
  assert.equal((await loadMainRoadmap({})).empty, true);
  serve(t, { '/me/roadmaps': { items: [{ id: '3', isRepresentative: false }] } });
  assert.deepEqual(await loadMainRoadmap({}), { roadmap: null, empty: false });
});

test('홈 대표 로드맵: 졸업 판정만 실패하면 로드맵은 그대로 표시', async t => {
  const { loadMainRoadmap } = await import('../src/homeSummary.js');
  serve(t, { '/me/roadmaps': { items: [{ id: '3', isRepresentative: true }] } });
  const { roadmap, credits, error } = await loadMainRoadmap({});
  assert.equal(roadmap.id, '3');
  assert.equal(credits, undefined);
  assert.equal(error.message, '서버 오류가 발생했습니다.');
});

test('졸업생 홈: 공개 로드맵 목록에서 본인 로드맵은 제외하고 4개까지', async t => {
  const { loadAlumniCases } = await import('../src/homeSummary.js');
  serve(t, {
    '/me/roadmaps': { items: [{ id: '2' }] },
    '/public/roadmaps': { items: ['1', '2', '3', '4', '5', '6'].map(id => ({ id, visibility: 'PUBLIC' })), nextCursor: null },
  });
  assert.deepEqual((await loadAlumniCases({}, {})).map(item => item.id), ['1', '3', '4', '5']);
});
