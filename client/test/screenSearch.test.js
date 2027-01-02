import test from 'node:test';
import assert from 'node:assert/strict';
import { screensFor, searchScreens } from '../src/screenSearch.js';

// 트랙 변경을 계산할 수 있는 3학년 2학기, 아직 트랙이 없는 신입생, 졸업생, 관리자
const student = { role: 'STUDENT', gradeLevel: 3, currentTermCode: '2', actualPrimaryTrack: { id: '1' }, actualSecondaryTrack: { id: '2' } };
const freshman = { role: 'STUDENT', gradeLevel: 1, currentTermCode: '2' };
const alumni = { role: 'ALUMNI' };
const admin = { role: 'ADMIN' };
const labels = (q, profile = student) => searchScreens(q, profile).map(s => s.label);

test('회의 예시: "트랙 비교"로 찾으면 트랙 조합 비교가 나온다', () => {
  assert.equal(labels('트랙 비교')[0], '트랙 조합 비교');
});

test('띄어쓰기와 관계없이 찾고, 이름이 맞는 화면을 비슷한 말보다 먼저 보여 준다', () => {
  assert.equal(labels('졸업시뮬')[0], '졸업 시뮬레이션');
  assert.deepEqual(labels('공강'), ['시간표']);
  assert.ok(labels('홀랜드').includes('트랙 추천'));
  assert.equal(labels('트랙')[0], '트랙 추천');
});

test('리뷰 반영: "비교과"는 학업 현황이 먼저, 학사일정·친구 시간표·희망 직무도 찾아진다', () => {
  assert.equal(labels('비교과')[0], '학업 현황');
  assert.equal(labels('학사일정')[0], '홈');
  assert.equal(labels('친구 시간표')[0], '시간표');
  assert.equal(labels('희망 직무')[0], '트랙 조합 비교');
});

test('로드맵 만들기와 편집은 로드맵 목록, 내 정보와 소명은 마이페이지로 찾는다', () => {
  for (const word of ['로드맵 만들기', '새 로드맵', '로드맵 편집']) assert.equal(labels(word)[0], '로드맵 목록');
  for (const word of ['마이페이지', '내 정보', '이용 정지', '소명']) assert.equal(labels(word, alumni)[0], '마이페이지');
  assert.deepEqual(labels('마이페이지', admin), []);
});

test('졸업생은 재수강과 트랙 변경, 신입생은 트랙 변경, 학생은 관리자 화면이 검색되지 않는다', () => {
  assert.deepEqual(labels('재수강', alumni), []);
  assert.ok(labels('재수강').includes('재수강'));
  assert.ok(labels('트랙 변경').includes('트랙 변경'));
  for (const profile of [alumni, freshman]) assert.ok(!labels('트랙 변경', profile).includes('트랙 변경'));
  assert.deepEqual(labels('신고 관리'), []);
  assert.deepEqual(labels('신고', admin), ['신고 관리']);
});

test('빈 검색어는 결과가 없고, 모든 화면 주소는 서로 다르다', () => {
  assert.deepEqual(searchScreens('  ', student), []);
  for (const profile of [student, alumni, admin]) {
    const to = screensFor(profile).map(s => s.to);
    assert.equal(new Set(to).size, to.length);
  }
});
