import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutPages } from '../src/sourceText.js';

test('출처의 쪽 번호만 빼고 나머지 이름은 남긴다', () => {
  assert.equal(withoutPages('2026학년도 2학기 학업이수가이드 14·15·25쪽'), '2026학년도 2학기 학업이수가이드');
  assert.equal(withoutPages('강의정보 책자 54~55쪽'), '강의정보 책자');
  assert.equal(withoutPages('2026-2 학업이수가이드 43쪽, 40쪽'), '2026-2 학업이수가이드');
  assert.equal(withoutPages('강의정보 책자 52쪽, 1학년 행은 신입생반 분반'), '강의정보 책자, 1학년 행은 신입생반 분반');
  assert.equal(withoutPages('2026-1 수강신청 책자 58쪽 상호인정과목'), '2026-1 수강신청 책자 상호인정과목');
  assert.equal(withoutPages('https://www.hansung.ac.kr/'), 'https://www.hansung.ac.kr/');
  assert.equal(withoutPages('13쪽'), null);
  assert.equal(withoutPages(null), null);
});
