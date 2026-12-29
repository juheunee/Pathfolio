import test from 'node:test';
import assert from 'node:assert/strict';
import { recognitionHeadline, shortageChanges, simulateRecognition, trackColumns } from '../src/recognition.js';

const change = (key, label, required, before, after) => ({
  key, label, required, trackId: key.split(':')[1], before: { actual: 0, withPlan: before }, after: { actual: 0, withPlan: after },
});
const total = change('TRACK_TOTAL:1', '모바일 합계', 39, 39, 36);
const requiredRow = change('TRACK_MAJOR_REQUIRED:1', '모바일 전공필수', 15, 15, 12);
const elective = change('TRACK_MAJOR_ELECTIVE:2', '웹공학 전공선택', 21, 15, 18);
const over = change('TRACK_TOTAL:2', '웹공학 합계', 39, 42, 45);

test('부족한 학점이 달라진 요건만 고르고 같은 트랙의 합계는 겹쳐 말하지 않는다', () => {
  assert.deepEqual(shortageChanges([total, requiredRow, over]).map(c => [c.key, c.delta]), [['TRACK_MAJOR_REQUIRED:1', 3]]);
  assert.deepEqual(shortageChanges([total, over]).map(c => c.key), ['TRACK_TOTAL:1']);
});

test('결론 한 줄은 더 필요한 학점과 줄어든 학점을 말한다', () => {
  const headline = (changes, eligibleWithPlan = false) => recognitionHeadline({ changes, after: { eligibleWithPlan } });
  assert.equal(headline([total, requiredRow, over]), '모바일 전공필수 3학점이 더 필요해져요');
  assert.equal(headline([requiredRow, elective]), '모바일 전공필수 3학점이 더 필요해지고, 웹공학 전공선택 3학점은 덜 필요해져요');
  assert.equal(headline([elective]), '부족하던 웹공학 전공선택 3학점이 줄어요');
  assert.equal(headline([over], true), '옮겨도 졸업 요건을 그대로 채워요');
  assert.equal(headline([over]), '옮겨도 부족한 학점은 그대로예요');
});

test('옮긴 과목은 옮긴 트랙 칸의 맨 위에 놓는다', () => {
  const course = (courseId, from, to) => ({ courseId, from: { trackId: from }, to: { trackId: to } });
  const data = { tracks: [{ id: '1' }, { id: '2' }], courses: [course('10', '1', '2'), course('11', '2', '1'), course('12', '1', '2')] };
  const ids = moved => trackColumns(data, moved).map(t => t.courses.map(c => c.courseId));
  assert.deepEqual(ids([]), [['10', '12'], ['11']]);
  assert.deepEqual(ids(['12']), [['10'], ['12', '11']]);
});

test('바꿀 과목만 보내고 다른 로드맵의 응답은 쓰지 않는다', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url.split('/api/v1')[1] ?? url, options.method, JSON.parse(options.body)]);
    return new Response(JSON.stringify({ roadmapId: '1', tracks: [], courses: [], changes: [], reassigned: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const moves = [{ courseId: '10', trackId: '2' }];
  await simulateRecognition({ token: 't' }, '1', moves);
  assert.deepEqual(calls[0].slice(1), ['POST', { moves }]);
  assert.match(calls[0][0], /\/roadmaps\/1\/recognition-simulation$/);
  await assert.rejects(simulateRecognition({ token: 't' }, '2', []), /확인할 수 없습니다/);
});
