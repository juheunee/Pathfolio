import test from 'node:test';
import assert from 'node:assert/strict';
import { changeText, getRetakeOptions, gpaText, retakeRequest, simulateRetakes } from '../src/retakeApi.js';

const items = [{ courseId: '5' }, { courseId: '9' }, { courseId: '12' }];

test('예상 성적을 고른 과목만 목록 순서대로 요청에 넣는다', () => {
  assert.deepEqual(retakeRequest(items, { 12: 'B+', 5: 'A0', 9: '' }), [
    { courseId: '5', expectedGrade: 'A0' },
    { courseId: '12', expectedGrade: 'B+' },
  ]);
  assert.deepEqual(retakeRequest(items, {}), []);
  assert.deepEqual(retakeRequest([{ courseId: 'temp' }], { temp: 'A0' }), []);
});

test('조회와 시뮬레이션 요청 주소와 본문', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  await getRetakeOptions({ token: 't' });
  await simulateRetakes({ token: 't' }, [{ courseId: '5', expectedGrade: 'A0' }]);
  const calls = fetch.mock.calls.map(c => c.arguments);
  assert.equal(calls[0][0], '/api/v1/me/retake-options');
  assert.equal(calls[0][1].headers.Authorization, 'Bearer t');
  assert.equal(calls[1][0], '/api/v1/me/retake-simulation');
  assert.deepEqual(JSON.parse(calls[1][1].body), { retakes: [{ courseId: '5', expectedGrade: 'A0' }] });
});

test('고른 과목이 없으면 요청하지 않는다', () => {
  assert.throws(() => simulateRetakes({}, []), /예상 성적/);
});

test('평점과 변화량 표시', () => {
  assert.equal(gpaText(3.5), '3.50');
  assert.equal(gpaText(null), '-');
  assert.equal(changeText(0.25), '+0.25');
  assert.equal(changeText(-1.5), '-1.50');
  assert.equal(changeText(0), '0.00');
  assert.equal(changeText(3, 0), '+3');
  assert.equal(changeText(undefined), '-');
});
