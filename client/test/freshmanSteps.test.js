import test from 'node:test';
import assert from 'node:assert/strict';
import { FRESHMAN_STEPS } from '../src/freshmanSteps.js';

test('신입생 홈 3단계: 트랙 추천 → 조합 비교 → 로드맵 만들기 순서', () => {
  assert.deepEqual(FRESHMAN_STEPS.map(s => s.to), ['/recommend', '/tracks/compare', '/roadmaps']);
});
