import test from 'node:test';
import assert from 'node:assert/strict';
import * as terms from '../src/terms.js';

test('어려운 말 설명은 비어 있지 않고, 재수강 한도 설명은 서버 규칙(12학점)과 같다', () => {
  for (const [name, text] of Object.entries(terms)) assert.ok(typeof text === 'string' && text.length > 10, name);
  assert.match(terms.RETAKE_LIMIT_HELP, /12학점/);
  assert.match(terms.WITH_PLAN_HELP, /수강 중/);
});
