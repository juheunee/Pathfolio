import test from 'node:test';
import assert from 'node:assert/strict';
import { hiddenText, withoutExisting } from '../src/insightsApi.js';

test('내 로드맵에 이미 있는 같은 종류·제목 마일스톤은 추천에서 뺀다', () => {
  const items = [{ kind: 'CERTIFICATE', title: '정보처리기사' }, { kind: 'EXAM', title: 'TOEIC 800점 이상' }, { kind: 'OTHER', title: '정보처리기사' }];
  const goals = [{ kind: 'CERTIFICATE', title: ' 정보처리기사 ' }];
  assert.deepEqual(withoutExisting(items, goals).map(m => m.kind), ['EXAM', 'OTHER']);
  assert.deepEqual(withoutExisting(undefined, goals), []);
});

test('표본 부족 안내는 실제 수 없이 기준만 보여 준다', () => {
  assert.equal(hiddenText(3, '공개한 같은 희망 직무 졸업생', '명'), '아직 공개한 같은 희망 직무 졸업생이 3명보다 적어 자료가 부족해요.');
  assert.equal(hiddenText(5, '공개한 로드맵', '개'), '아직 공개한 로드맵이 5개보다 적어 자료가 부족해요.');
  assert.doesNotMatch(hiddenText(5, '공개한 로드맵', '개'), /4개/);
});
