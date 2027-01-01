import test from 'node:test';
import assert from 'node:assert/strict';
import { koreanTime } from '../src/koreanTime.js';

test('시각은 실행 환경과 관계없이 오전, 오후로 표시한다', () => {
  const format = koreanTime({ month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' });
  assert.equal(format(new Date('2027-01-03T00:06:00Z')), '1월 3일 오전 9:06');
  assert.equal(format(new Date('2027-01-03T12:06:00Z')), '1월 3일 오후 9:06');
});
