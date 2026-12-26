import test from 'node:test';
import assert from 'node:assert/strict';
import { hiddenText, withoutExisting } from '../src/insightsApi.js';

test('내 로드맵에 이미 있는 같은 종류·제목 마일스톤은 추천에서 뺀다', () => {
  const items = [{ kind: 'CERTIFICATE', title: '정보처리기사' }, { kind: 'EXAM', title: 'TOEIC 800점 이상' }, { kind: 'OTHER', title: '정보처리기사' }];
  const goals = [{ kind: 'CERTIFICATE', title: ' 정보처리기사 ' }];
  assert.deepEqual(withoutExisting(items, goals).map(m => m.kind), ['EXAM', 'OTHER']);
  assert.deepEqual(withoutExisting(undefined, goals), []);
});

test('표본 부족 안내는 단위에 맞는 조사를 쓴다', () => {
  assert.equal(hiddenText(2, 3, '같은 희망 직무 졸업생', '명'), '아직 같은 희망 직무 졸업생이 2명이라(3명 이상일 때 표시) 자료가 부족해요.');
  assert.equal(hiddenText(4, 5, '집계 대상 로드맵', '개'), '아직 집계 대상 로드맵이 4개라(5개 이상일 때 표시) 자료가 부족해요.');
});
