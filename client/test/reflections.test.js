import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyDraft, getReflections, lastNextChange, reflectionBody, reflectionState, reflectionTerms, saveReflection,
} from '../src/reflections.js';

const input = { satisfaction: 4, wentWell: '  과제  ', nextChange: '복습' };
const term = {
  academicYear: 2025, termCode: '1', resultsPosted: true, canWrite: true,
  recordResults: [{ recordId: '9', status: 'FAILED' }], reflection: null,
};
const terms = (...items) => reflectionTerms({ items }, [], []);

test('점수 미선택, 범위 밖, 소수, 문자열 점수는 거부한다', () => {
  for (const satisfaction of [null, 0, 6, 2.5, '4'])
    assert.throws(() => reflectionBody({ ...input, satisfaction }));
  for (const satisfaction of [1, 2, 3, 4, 5])
    assert.equal(reflectionBody({ ...input, satisfaction }).satisfaction, satisfaction);
  assert.equal(emptyDraft.satisfaction, null);
});

test('빈 값과 501자는 거부하고 공백 정리 후 500자는 허용한다', () => {
  for (const key of ['wentWell', 'nextChange']) {
    for (const value of ['', '   ', '가'.repeat(501)]) assert.throws(() => reflectionBody({ ...input, [key]: value }));
    assert.equal(reflectionBody({ ...input, [key]: ' ' + '가'.repeat(500) })[key].length, 500);
  }
});

test('학년도와 학기 코드로 원장 행을 묶고 재수강의 현재 상태를 과거에 적용하지 않는다', () => {
  const row = { id: '9', takenYear: 2025, termCode: '1', gradeLetter: 'F', earnedCredits: 0, current: { status: 'EARNED' } };
  const activity = { earnedYear: 2025, termCode: '1', earnedPoints: 250 };
  const [t] = reflectionTerms({ items: [term] }, [row, { ...row, takenYear: 2026 }, { ...row, termCode: '2' }],
    [activity, { ...activity, termCode: 'SUMMER' }]);
  assert.equal(t.courses.length, 1);
  assert.equal(t.courses[0].outcome, 'FAILED');
  assert.equal(t.credits, 0);
  assert.deepEqual(t.activities, [activity]);
  assert.equal(t.recognizedPoints, undefined);
});

test('공식 학기별 한 건만 표시하고 빈 목록에서 미래 학기를 만들지 않는다', () => {
  assert.deepEqual(terms(), []);
  assert.throws(() => terms(term, term));
  assert.throws(() => terms({ ...term, termCode: '3' }));
  const list = terms(...['1', '2', 'SUMMER', 'WINTER', 'SANGSANG'].map(termCode => ({ ...term, termCode })));
  assert.deepEqual(list.map(t => t.termCode), ['WINTER', '2', 'SANGSANG', 'SUMMER', '1']);
  assert.equal(reflectionState(list[0]), '미작성');
});

test('결과 미확정과 서버 쓰기 제한은 저장하지 않고 기존 글은 표시한다', () => {
  const [pending] = terms({ ...term, resultsPosted: false });
  const [old] = terms({ ...term, canWrite: false, reflection: input });
  assert.equal(reflectionState(pending), '결과 미확정');
  assert.equal(reflectionState(old), '작성 완료');
  for (const item of [pending, old]) assert.throws(() => saveReflection({}, item, input));
});

test('신규와 수정 모두 본인 학기의 동일 PUT을 사용하고 계정·로드맵 ID는 전송하지 않는다', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ items: [] }));
  const auth = { token: 'test' };
  await getReflections(auth);
  assert.equal(mock.mock.calls[0].arguments[0], '/api/v1/me/reflections');
  for (const reflection of [null, input]) {
    const [item] = terms({ ...term, reflection });
    await saveReflection(auth, item, { ...input, accountId: '7', roadmapId: '8' });
    const [url, options] = mock.mock.calls.at(-1).arguments;
    assert.equal(url, '/api/v1/me/reflections/2025/1');
    assert.equal(options.method, 'PUT');
    assert.equal(options.headers.Authorization, 'Bearer test');
    assert.deepEqual(JSON.parse(options.body), { ...input, wentWell: '과제' });
  }
});

test('지난 회고의 바꿀 점은 회고를 쓴 가장 최근 학기에서 가져오고 회고가 없으면 없음', () => {
  const wrote = (academicYear, termCode, nextChange) => ({ academicYear, termCode, reflection: { nextChange } });
  const items = [wrote(2026, 'SUMMER', '여름'), wrote(2025, '2', '작년'), wrote(2026, '1', '봄'), { academicYear: 2026, termCode: '2', reflection: null }];
  assert.equal(lastNextChange(items), '여름');
  assert.equal(lastNextChange(items.slice(3)), null);
  assert.equal(lastNextChange([]), null);
});
