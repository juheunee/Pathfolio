import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_REQUIREMENT, listedCreditsHelp, requirementTotal } from '../src/trackRequirement.js';
import { CATEGORIES } from '../src/trackInfo.js';

test('트랙 졸업 기준은 전공기초 3, 전공필수 15, 전공선택 21로 합계 39학점', () => {
  assert.deepEqual(TRACK_REQUIREMENT.map(r => r.credits), [3, 15, 21]);
  assert.equal(requirementTotal(), 39);
});

test('막대 구분은 과목 탭 구분과 같은 순서', () => {
  assert.deepEqual(TRACK_REQUIREMENT.map(r => r.category), CATEGORIES);
});

test('과목 탭 설명은 목록의 합계와 졸업에 필요한 학점을 구분', () => {
  assert.equal(listedCreditsHelp('MAJOR_ELECTIVE'), '목록에 있는 과목 수와 학점이에요. 졸업하려면 이 중 21학점 이상이 필요해요.');
});
