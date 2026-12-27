import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyText, getSimilarCourses, recognitionText } from '../src/similarCourses.js';

test('추천이 없을 때 이유 문구', () => {
  assert.match(emptyText({ reason: 'FEW_COURSES', minMyCourses: 5, items: [] }), /5개 이상/);
  assert.match(emptyText({ reason: 'FEW_PEERS', minPeers: 5, items: [] }), /5명 미만/);
  assert.match(emptyText({ reason: null, items: [] }), /새 과목이 없어요/);
  assert.equal(emptyText({ reason: null, items: [{}] }), null);
});

test('내 트랙 인정 문구: 트랙, 이수구분, 권장 학년', () => {
  assert.equal(recognitionText([
    { track: { name: '웹공학' }, category: 'MAJOR_ELECTIVE', recommendedYear: 3 },
    { track: { name: '모바일소프트웨어' }, category: 'MAJOR_REQUIRED', recommendedYear: null },
  ]), '웹공학 전공선택 · 3학년 권장, 모바일소프트웨어 전공필수');
  assert.equal(recognitionText([]), '');
});

test('요청 주소', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ items: [] }));
  await getSimilarCourses({ token: 't' });
  assert.match(String(fetch.mock.calls[0].arguments[0]), /\/me\/similar-courses$/);
});

test('대표 로드맵에 담아서 뺀 과목 안내', async () => {
  const { plannedText } = await import('../src/similarCourses.js');
  assert.equal(plannedText(3), '대표 로드맵에 이미 담은 3과목은 뺐어요.');
  assert.equal(plannedText(0), '');
  assert.match(emptyText({ reason: null, items: [], plannedExcluded: 4 }), /이미 대표 로드맵에 다 담았어요/);
});
