import test from 'node:test';
import assert from 'node:assert/strict';
import { courseLabel, creditSummary, extraRequirements, pointAdvice, selectedRoadmap, status, unit, validReport, verdictBadge } from '../src/graduation.js';

const total = { key: 'TOTAL_CREDITS', actual: 91, required: 130, withPlan: 106 };
const progress = { creditsByCategory: [total], inProgressCredits: 15, plannedCredits: 0 };

test('수강 중 학점을 계획 반영 값에 다시 더하지 않는다', () => {
  assert.equal(creditSummary(progress).withPlan, 106);
  assert.equal(creditSummary(progress).remaining, 24);
  assert.equal(creditSummary(null, { requirements: [total] }).actual, 91);
  assert.equal(creditSummary({ creditsByCategory: [] }), null);
});

test('초과 학점과 0 기준에서도 막대는 범위 안에 그린다', () => {
  const over = creditSummary(progress, { requirements: [{ ...total, actual: 125, withPlan: 140 }] });
  assert.equal(over.withPlan, 140);
  assert.equal(over.remaining, 0);
  assert.ok(over.segments.reduce((a, b) => a + b) <= 100);
  assert.deepEqual(creditSummary(null, { requirements: [{ ...total, actual: 0, withPlan: 0, required: 0 }] }).segments, [0, 0, 0]);
});

test('영역 수와 비교과는 학점과 구분한다', () => {
  assert.deepEqual(['TRACK_TOTAL:1', 'LIBERAL_AREAS', 'EXTRACURRICULAR_POINTS'].map(unit), ['학점', '영역', '포인트']);
});

test('현재와 계획 충족 상태를 서버 플래그로 구분한다', () => {
  assert.equal(status(true, true), '현재 충족');
  assert.equal(status(false, true), '계획 시 충족');
  assert.equal(status(false, false), '추가 계획 필요');
  assert.equal(status(null, null), '판단 보류');
});

test('IPP 전용 후보만 표시하고 안내가 없으면 달성 가능성을 판단하지 않는다', () => {
  assert.equal(courseLabel({ isIppOnly: true }), 'IPP 참여 학생용');
  assert.equal(courseLabel({ isIppOnly: false }), null);
  assert.equal(pointAdvice(null), null);
  assert.match(pointAdvice({ achievable: false }), /확인/);
});

test('명시한 로드맵이 우선이며 접근할 수 없는 ID는 대표로 대체하지 않는다', () => {
  const items = [{ id: '1' }, { id: '2', isRepresentative: true }];
  assert.equal(selectedRoadmap(items, null).id, '2');
  assert.equal(selectedRoadmap(items, '1').id, '1');
  assert.equal(selectedRoadmap(items, '3'), undefined);
  assert.equal(selectedRoadmap([], null), undefined);
});


test('전환 전 로드맵 응답과 빈 성공 응답은 표시하지 않는다', () => {
  const data = { roadmapId: '1', creditsByCategory: [], extracurricular: { byCategory: [] }, roadmapCompletion: {} };
  assert.ok(validReport('/roadmaps/1/progress', data));
  assert.equal(validReport('/roadmaps/2/progress', data), false);
  assert.equal(validReport('/roadmaps/1/graduation-simulation', {}), false);
});

test('졸업 판정 배지는 서버 판정값만 옮긴다', () => {
  const basis = { admissionYear: 2024 };
  assert.deepEqual(verdictBadge({ eligibleActual: true, eligibleWithPlan: true }, basis), { label: '졸업 가능', tone: 'pass' });
  assert.equal(verdictBadge({ eligibleActual: false, eligibleWithPlan: true }, basis).label, '계획대로면 졸업 가능');
  assert.equal(verdictBadge({ eligibleActual: false, eligibleWithPlan: false }, basis).label, '졸업 불가');
  // 기준이 없거나 판정값이 비면 보류(빈 요건으로 가능 표시 금지)
  assert.equal(verdictBadge({ eligibleActual: null, eligibleWithPlan: null }, basis).label, '판단 보류');
  assert.equal(verdictBadge({ eligibleActual: true, eligibleWithPlan: true }, null).label, '판단 보류');
});

test('캡스톤·산학협력 안내는 컴퓨터공학부 트랙이 있는 로드맵에만 표시한다', () => {
  assert.deepEqual(extraRequirements(['UXUI', 'VISUAL'], 2024), []);
  const mixed = extraRequirements(['BA', 'WEB'], 2024);
  assert.deepEqual(mixed.map(x => x.key), ['CAPSTONE', 'INDUSTRY_PROJECT']);
  assert.equal(mixed[0].applies, '2024학번 · 적용 대상');
  assert.equal(extraRequirements(['MOBILE', 'WEB'], 2016)[0].applies, '2016학번 · 적용 대상 아님');
  assert.equal(extraRequirements(['MOBILE', 'WEB'], undefined)[0].applies, '학번 정보 없음 · 확인 필요');
  // 산학협력은 졸업 시점 기준이라 학번으로 정하지 않음
  assert.equal(mixed[1].applies, '졸업 시점 기준 · 확인 필요');
});

test('배지 아래 한 줄은 판정을 되풀이하지 않고 할 일을 말한다', async () => {
  const { verdictHeadline } = await import('../src/graduation.js');
  const basis = { admissionYear: 2024 };
  const total = (actual, withPlan) => [{ key: 'TOTAL_CREDITS', actual, withPlan, required: 130 }];
  assert.equal(verdictHeadline({ eligibleWithPlan: true, requirements: total(85, 130), missingCredits: [] }, basis), '앞으로 45학점을 들으면 돼요');
  assert.equal(verdictHeadline({ eligibleActual: true, eligibleWithPlan: true, requirements: total(133, 133), missingCredits: [] }, basis), '지금까지 들은 과목만으로 계산 대상 요건을 모두 채웠어요');
  assert.equal(verdictHeadline({ eligibleWithPlan: false, requirements: total(60, 100), missingCredits: [{}, {}] }, basis), '계획을 반영해도 부족한 요건이 2개 있어요');
  assert.equal(verdictHeadline(null, null), '입학년도에 맞는 기준이 없어 판단을 보류합니다');
  // 배지 문구("계획대로면 졸업 가능")와 같은 말을 쓰지 않음
  assert.doesNotMatch(verdictHeadline({ eligibleWithPlan: true, requirements: total(85, 130), missingCredits: [] }, basis), /졸업 가능|충족이 예상/);
});

test('배지 아래 한 줄: 수강 중 학점이 있으면 포함한다고 밝힘', async () => {
  const { verdictHeadline } = await import('../src/graduation.js');
  const s = { eligibleWithPlan: true, requirements: [{ key: 'TOTAL_CREDITS', actual: 85, withPlan: 130, required: 130 }], missingCredits: [] };
  assert.equal(verdictHeadline(s, { admissionYear: 2024 }, 15), '수강 중인 15학점을 포함해 45학점을 들으면 돼요');
});
