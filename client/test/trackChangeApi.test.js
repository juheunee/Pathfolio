import test from 'node:test';
import assert from 'node:assert/strict';
import { eligibilityText, groupByDepartment, sameCombination, trackChangeError, trackChangeRequest } from '../src/trackChangeApi.js';

test('지금과 같은 조합은 1·2트랙 순서만 바꿔도 같은 조합으로 본다', () => {
  const current = { primary: '1', secondary: '2' };
  assert.equal(sameCombination(current, '1', '2'), true);
  assert.equal(sameCombination(current, '2', '1'), true);
  assert.equal(sameCombination(current, '1', '3'), false);
  assert.equal(sameCombination({}, '1', '2'), false);
});

test('로드맵을 고른 경우에만 roadmapId 를 보낸다', () => {
  assert.deepEqual(trackChangeRequest({ primaryId: '1', secondaryId: '3', roadmapId: '' }),
    { newPrimaryTrackId: '1', newSecondaryTrackId: '3' });
  assert.deepEqual(trackChangeRequest({ primaryId: '1', secondaryId: '3', roadmapId: '12' }),
    { newPrimaryTrackId: '1', newSecondaryTrackId: '3', roadmapId: '12' });
});

test('422 오류는 학생이 이해할 문장으로 바꾼다', () => {
  assert.match(trackChangeError({ code: 'TRACK_CHANGE_NOT_ALLOWED', details: { currentTermOrdinal: 2 } }), /3~7학기.*지금 2학기/);
  assert.match(trackChangeError({ code: 'NO_CURRENT_TRACKS' }), /1·2트랙 정보가 없어/);
  assert.equal(trackChangeError({ code: 'OTHER', message: '서버 메시지' }), '서버 메시지');
});

test('졸업 판정 문구와 학부별 트랙 묶음', () => {
  assert.deepEqual([true, false, null].map(eligibilityText), ['충족', '부족', '판단 보류']);
  const groups = groupByDepartment([
    { id: '1', name: '모바일', department: { name: '컴퓨터공학부' } },
    { id: '3', name: 'BA', department: { name: '사회과학부' } },
    { id: '2', name: '웹', department: { name: '컴퓨터공학부' } },
  ]);
  assert.deepEqual(groups.map(g => [g.name, g.items.map(t => t.id)]), [['컴퓨터공학부', ['1', '2']], ['사회과학부', ['3']]]);
});
