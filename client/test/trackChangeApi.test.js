import test from 'node:test';
import assert from 'node:assert/strict';
import { eligibilityText, groupByDepartment, sameCombination, trackChangeBlock, trackChangeError, trackChangeRequest } from '../src/trackChangeApi.js';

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
  assert.match(trackChangeError({ code: 'NO_CURRENT_TRACKS' }), /등록된 내 트랙이 없어/);
  assert.equal(trackChangeError({ code: 'OTHER', message: '서버 메시지' }), '서버 메시지');
});

test('3~7학기 재학생이 아니거나 내 트랙이 없으면 계산 전에 이유를 안내한다', () => {
  const student = { role: 'STUDENT', gradeLevel: 3, currentTermCode: '2', actualPrimaryTrack: { id: '1' }, actualSecondaryTrack: { id: '2' } };
  assert.equal(trackChangeBlock(student), null);
  assert.equal(trackChangeBlock({ ...student, gradeLevel: 2, currentTermCode: '1' }), null);
  assert.match(trackChangeBlock({ ...student, gradeLevel: 1 }), /지금 2학기/);
  assert.match(trackChangeBlock({ ...student, gradeLevel: 4 }), /지금 8학기/);
  assert.equal(trackChangeBlock({ ...student, role: 'ALUMNI' }), '트랙은 3~7학기 재학생만 바꿀 수 있어요.');
  assert.match(trackChangeBlock({ ...student, actualSecondaryTrack: null }), /내 트랙이 없어/);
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

test('트랙 변경과 조합 비교는 같은 묶음 기준: 학부별, 이름은 "단과대학 학부"', async () => {
  const { groupByDepartment: shared } = await import('../src/trackGroups.js');
  assert.equal(groupByDepartment, shared);
  const groups = shared([{ id: '1', name: '모바일', department: { name: '컴퓨터공학부', collegeName: 'IT공과대학' } }, { id: '9', name: '기타' }]);
  assert.deepEqual(groups.map(g => g.label), ['IT공과대학 컴퓨터공학부', '기타']);
});

test('트랙 변경 결론 한 줄', async () => {
  const { trackChangeSummary } = await import('../src/trackChangeApi.js');
  const base = {
    currentTracks: [{ trackId: '1', name: '모바일소프트웨어트랙' }, { trackId: '2', name: '웹공학트랙' }],
    newTracks: [{ trackId: '1', name: '모바일소프트웨어트랙' }, { trackId: '4', name: '빅데이터트랙' }],
    remainingTerms: 3,
  };
  assert.equal(trackChangeSummary({ ...base, convertedCredits: 24, newTrackStatus: [{ name: '모바일소프트웨어트랙', shortBy: 0 }, { name: '빅데이터트랙', shortBy: 21 }] }),
    '빅데이터트랙으로 바꾸면 웹공학트랙에서 인정받던 24학점이 일반선택으로 바뀌고, 빅데이터트랙은 21학점이 더 필요해요(남은 정규학기 3학기).');
  assert.equal(trackChangeSummary({ ...base, convertedCredits: 0, newTrackStatus: [{ name: '빅데이터트랙', shortBy: 0 }] }),
    '빅데이터트랙으로 바꾸면 일반선택으로 바뀌는 학점은 없고, 바꾼 조합의 트랙 학점은 모두 채워요.');
});

test('트랙 변경 결론: 합계는 채웠어도 구분별로 부족하면 구분별 부족분의 합으로', async () => {
  const { trackChangeSummary } = await import('../src/trackChangeApi.js');
  const base = {
    currentTracks: [{ trackId: '1', name: '모바일소프트웨어트랙' }, { trackId: '2', name: '웹공학트랙' }],
    newTracks: [{ trackId: '4', name: '빅데이터트랙' }, { trackId: '2', name: '웹공학트랙' }],
    convertedCredits: 27, remainingTerms: 2,
  };
  // 웹공학: 합계 3 부족이지만 전필 3 초과 + 전선 6 부족 → 실제 6학점
  const web = { name: '웹공학트랙', shortBy: 3, byCategory: [{ category: 'MAJOR_BASIC', shortBy: 0 }, { category: 'MAJOR_REQUIRED', shortBy: 0 }, { category: 'MAJOR_ELECTIVE', shortBy: 6 }] };
  assert.match(trackChangeSummary({ ...base, newTrackStatus: [web] }), /웹공학트랙은 6학점이 더 필요해요/);
  // 합계는 0 이지만 전필이 부족하면 "모두 채워요"가 아님
  const filled = { name: '웹공학트랙', shortBy: 0, byCategory: [{ category: 'MAJOR_REQUIRED', shortBy: 3 }, { category: 'MAJOR_ELECTIVE', shortBy: 0 }] };
  assert.match(trackChangeSummary({ ...base, newTrackStatus: [filled] }), /웹공학트랙은 3학점이 더 필요해요/);
});
