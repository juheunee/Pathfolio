import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_REQUIREMENT, requiredCredits, requirementTotal } from '../src/trackRequirement.js';
import { CATEGORIES } from '../src/trackInfo.js';

test('트랙 졸업 기준은 전공기초 3, 전공필수 15, 전공선택 21로 합계 39학점', () => {
  assert.deepEqual(TRACK_REQUIREMENT.map(r => r.credits), [3, 15, 21]);
  assert.equal(requirementTotal(), 39);
});

test('막대 구분은 과목 탭 구분과 같은 순서', () => {
  assert.deepEqual(TRACK_REQUIREMENT.map(r => r.category), CATEGORIES);
});

test('이수 구분별 졸업에 필요한 학점', () => {
  assert.equal(requiredCredits('MAJOR_ELECTIVE'), 21);
});
