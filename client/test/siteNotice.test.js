import test from 'node:test';
import assert from 'node:assert/strict';
import { SITE_NOTICE } from '../src/siteNotice.js';

test('공통 안내에 출처와 시연용 안내가 함께 들어간다', () => {
  assert.match(SITE_NOTICE, /학업이수가이드/);
  assert.match(SITE_NOTICE, /시연용 서비스/);
  assert.doesNotMatch(SITE_NOTICE, /\d+쪽/);
});
