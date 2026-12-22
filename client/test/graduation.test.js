import test from 'node:test';
import assert from 'node:assert/strict';
import { courseLabel, creditSummary, pointAdvice, selectedRoadmap, status, unit, validReport } from '../src/graduation.js';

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
