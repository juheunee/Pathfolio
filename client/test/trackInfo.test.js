import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combinationLabel, offeredText, recognitionGroups, yearText } from '../src/trackInfo.js';
test('track labels show combination facts and offered terms without guessing', () => {
  assert.equal(combinationLabel(true, true), '같은 학부 조합');
  assert.equal(combinationLabel(false, false), '다른 학부 조합(다른 단과대학)');
  assert.equal(offeredText([{ termCode: '2', academicYear: null }, { termCode: '2', academicYear: 2026 }]), '매년 2학기');
  assert.equal(offeredText([{ termCode: '2', academicYear: 2026 }]), '2026-2학기 개설');
  assert.equal(offeredText([]), '확인 필요');
  // 책자 기록이 여러 개면 학기 종류와 기간으로 줄임
  const records = [
    { termCode: '2', academicYear: 2026 }, { termCode: '1', academicYear: 2025 }, { termCode: '2', academicYear: 2024 },
  ];
  assert.equal(offeredText(records), '1, 2학기 개설 기록(2024-2학기~2026-2학기)');
  assert.equal(offeredText([{ termCode: '2', academicYear: 2024 }, { termCode: '2', academicYear: 2025 }]), '2학기 개설 기록(2024-2학기~2025-2학기)');
});

test('권장 학년은 1~4학년만 표시하고 없으면 생략한다', () => {
  assert.equal(yearText(3), '3학년 권장');
  assert.equal(yearText(null), null);
  assert.equal(yearText(0), null);
});

test('과목의 인정 트랙은 이수 구분별로 묶고, 권장 학년은 같으면 한 번만 다르면 트랙별로 표시', () => {
  const rule = (trackName, category, recommendedYear) => ({ trackName, category, recommendedYear });
  assert.deepEqual(recognitionGroups([
    rule('웹공학트랙', 'MAJOR_ELECTIVE', 3), rule('모바일소프트웨어트랙', 'MAJOR_REQUIRED', 3), rule('빅데이터트랙', 'MAJOR_ELECTIVE', 3),
  ]), { year: '3학년 권장', groups: [
    { label: '전공필수', tracks: '모바일소프트웨어트랙' }, { label: '전공선택', tracks: '웹공학트랙, 빅데이터트랙' },
  ] });
  assert.deepEqual(recognitionGroups([
    rule('웹공학트랙', 'MAJOR_ELECTIVE', 2), rule('빅데이터트랙', 'MAJOR_ELECTIVE', 3), rule('모바일소프트웨어트랙', 'MAJOR_ELECTIVE', null),
  ]), { year: null, groups: [{ label: '전공선택', tracks: '웹공학트랙(2학년 권장), 빅데이터트랙(3학년 권장), 모바일소프트웨어트랙' }] });
  assert.deepEqual(recognitionGroups([rule('웹공학트랙', 'MAJOR_ELECTIVE', null)]), { year: null, groups: [{ label: '전공선택', tracks: '웹공학트랙' }] });
  assert.deepEqual(recognitionGroups([]), { year: null, groups: [] });
});
