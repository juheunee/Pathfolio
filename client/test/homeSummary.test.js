import test from 'node:test';
import assert from 'node:assert/strict';
import { graduationSummary, representativeOf } from '../src/homeSummary.js';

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
