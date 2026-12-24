import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsFilters, percent } from '../src/adminAnalytics.js';

test('집계 조건은 올바른 학부 ID와 학년, 졸업생만 사용하고 나머지는 버림', () => {
  assert.equal(analyticsFilters(new URLSearchParams('departmentId=2&gradeLevel=ALUMNI&page=3')).toString(), 'departmentId=2&gradeLevel=ALUMNI');
  assert.equal(analyticsFilters(new URLSearchParams('departmentId=abc&gradeLevel=5')).toString(), '');
});

test('비율은 정수로 반올림하고 전체가 0이면 0', () => {
  assert.equal(percent(52, 53), 98);
  assert.equal(percent(0, 0), 0);
});
