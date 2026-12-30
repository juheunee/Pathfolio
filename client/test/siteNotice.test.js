import test from 'node:test';
import assert from 'node:assert/strict';
import { SITE_NOTICE, withSampleNote } from '../src/siteNotice.js';

test('공통 안내에 출처와 시연용 안내가 함께 들어간다', () => {
  assert.match(SITE_NOTICE, /학업이수가이드/);
  assert.match(SITE_NOTICE, /시연용 서비스/);
  assert.doesNotMatch(SITE_NOTICE, /\d+쪽/);
});

test('가상 데이터 집계는 서버 안내 뒤에 짧은 표시를 붙인다', () => {
  assert.equal(withSampleNote('집계 기준입니다.', true), '집계 기준입니다. · 가상 데이터 포함');
  assert.equal(withSampleNote('집계 기준입니다.', false), '집계 기준입니다.');
  assert.equal(withSampleNote(null, true), '가상 데이터 포함');
});
