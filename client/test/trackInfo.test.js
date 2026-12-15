import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combinationLabel, offeredText } from '../src/trackInfo.js';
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
  assert.equal(offeredText(records), '1·2학기 개설 기록(2024-2학기~2026-2학기)');
  assert.equal(offeredText([{ termCode: '2', academicYear: 2024 }, { termCode: '2', academicYear: 2025 }]), '2학기 개설 기록(2024-2학기~2025-2학기)');
});
