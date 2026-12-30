import test from 'node:test';
import assert from 'node:assert/strict';
import { screensFor, searchScreens } from '../src/screenSearch.js';

const labels = (q, role = 'STUDENT') => searchScreens(q, role).map(s => s.label);

test('회의 예시: "트랙 비교"로 찾으면 트랙 조합 비교가 나온다', () => {
  assert.equal(labels('트랙 비교')[0], '트랙 조합 비교');
});

test('띄어쓰기와 관계없이 찾고, 이름이 맞는 화면을 비슷한 말보다 먼저 보여 준다', () => {
  assert.equal(labels('졸업시뮬')[0], '졸업 시뮬레이션');
  assert.deepEqual(labels('공강'), ['시간표']);
  assert.ok(labels('홀랜드').includes('트랙 추천'));
  assert.equal(labels('트랙')[0], '트랙 추천');
});

test('졸업생은 재수강·트랙 변경, 학생은 관리자 화면이 검색되지 않는다', () => {
  assert.deepEqual(labels('재수강', 'ALUMNI'), []);
  assert.ok(labels('재수강', 'STUDENT').includes('재수강'));
  assert.deepEqual(labels('신고 관리'), []);
  assert.deepEqual(labels('신고', 'ADMIN'), ['신고 관리']);
});

test('빈 검색어는 결과가 없고, 모든 화면 주소는 서로 다르다', () => {
  assert.deepEqual(searchScreens('  ', 'STUDENT'), []);
  for (const role of ['STUDENT', 'ALUMNI', 'ADMIN']) {
    const to = screensFor(role).map(s => s.to);
    assert.equal(new Set(to).size, to.length);
  }
});
