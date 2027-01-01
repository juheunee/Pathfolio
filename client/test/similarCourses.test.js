import test from 'node:test';
import assert from 'node:assert/strict';
import { basisText, emptyText, getSimilarCourses, gradeText, recognitionText } from '../src/similarCourses.js';

test('추천이 없을 때 이유 문구', () => {
  assert.match(emptyText({ reason: 'FEW_COURSES', minMyCourses: 5, items: [] }), /5개 이상/);
  assert.match(emptyText({ reason: 'FEW_PEERS', minPeers: 5, items: [] }), /5명 미만/);
  assert.match(emptyText({ reason: null, items: [] }), /새 과목이 없어요/);
  assert.equal(emptyText({ reason: null, items: [{}] }), null);
});

const elective = { track: { name: '웹공학트랙' }, category: 'MAJOR_ELECTIVE', recommendedYear: 3 };
const mobile = { track: { name: '모바일소프트웨어트랙' }, category: 'MAJOR_REQUIRED', recommendedYear: 2 };

test('내 트랙 인정 문구: 두 트랙에서 같으면 이수 구분만, 다르거나 한 트랙이면 트랙도 표시', () => {
  assert.equal(recognitionText([elective, { ...mobile, category: 'MAJOR_ELECTIVE' }]), '전공선택');
  assert.equal(recognitionText([elective, mobile]), '전공선택(웹공학트랙), 전공필수(모바일소프트웨어트랙)');
  assert.equal(recognitionText([mobile]), '전공필수(모바일소프트웨어트랙)');
  assert.equal(recognitionText([]), '');
});

test('권장 학년: 같으면 한 번만, 다르면 낮은 학년부터, 없으면 빈 문자열', () => {
  assert.equal(gradeText([elective, elective]), '3학년');
  assert.equal(gradeText([elective, mobile]), '2학년, 3학년');
  assert.equal(gradeText([{ ...mobile, recommendedYear: null }]), '');
});

test('요청 주소', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ items: [] }));
  await getSimilarCourses({ token: 't' });
  assert.match(String(fetch.mock.calls[0].arguments[0]), /\/me\/similar-courses$/);
});

test('추천 기준 설명에는 비교한 학생 수와 수강 전 확인할 것이 들어감', () => {
  assert.match(basisText({ peerCount: 10 }), /10명.*개설 여부와 선수과목/);
});

test('비슷한 학생들의 과목을 이미 모두 계획에 담았을 때의 문구', () => {
  assert.match(emptyText({ reason: null, items: [], plannedExcluded: 4 }), /이미 대표 로드맵에 다 담았어요/);
});
