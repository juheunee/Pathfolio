import test from 'node:test';
import assert from 'node:assert/strict';
import { sheetGoals, sheetRequirements, sheetYears } from '../src/roadmapSheet.js';

const card = (id, termId, extra = {}) => ({ id, termId, kind: 'COURSE', courseId: '9', title: '알고리즘', credits: 3, sortOrder: 1, ...extra });
const grade = (takenYear, termCode, gradeLetter) => ({ course: { id: '9' }, takenYear, termCode, gradeLetter });

test('정규학기는 비어 있어도 남기고 계획이 없는 계절학기는 뺀다', () => {
  const [first] = sheetYears([
    { id: '1', planYear: 1, termCode: '1', items: [] },
    { id: '2', planYear: 1, termCode: 'SUMMER', items: [] },
    { id: '3', planYear: 1, termCode: 'WINTER', items: [card('5', '3', { kind: 'EXTERNAL', title: null, customTitle: '해커톤', courseId: null })] },
  ], [], { planYear: 1, termCode: '1' });
  assert.deepEqual(first.terms.map(term => [term.name, term.current]), [['1학년 1학기', true], ['1학년 2학기', false], ['1학년 겨울', false]]);
  assert.deepEqual(first.terms[2].items.map(item => [item.title, item.note, item.grade]), [['해커톤', '교외활동', null]]);
});

test('재수강 카드에는 마지막 성적, 처음 들은 카드에는 처음 성적을 넣는다', () => {
  const terms = [
    { id: '1', planYear: 1, termCode: '1', items: [card('5', '1')] },
    { id: '2', planYear: 2, termCode: '1', items: [card('6', '2', { isRetake: true })] },
  ];
  const letters = records => sheetYears(terms, records).slice(0, 2).map(({ terms: [term] }) => term.items[0].grade);
  assert.deepEqual(letters([grade(2025, '1', 'A0'), grade(2024, '1', 'C+')]), ['C+', 'A0']);
  // 아직 성적이 나오지 않은 재수강은 비워 둠
  assert.deepEqual(letters([grade(2024, '1', 'C+'), grade(2025, '1', null)]), ['C+', null]);
});

test('목표나 적용 기준이 없으면 그 영역을 비운다', () => {
  assert.deepEqual(sheetGoals([]), []);
  assert.deepEqual(sheetGoals([{ id: '1', yearAfterGraduation: 2, title: '이직', sortOrder: 1 }]).map(goal => goal.titles), [[], ['이직'], [], [], []]);
  assert.deepEqual(sheetRequirements(null), []);
  const requirements = [{ key: 'TOTAL_CREDITS', actual: 85, withPlan: 130, required: 130 }, { key: 'LIBERAL_AREAS', actual: 4, withPlan: 4, required: 4 }];
  assert.deepEqual(sheetRequirements({ basis: {}, requirements }), [{ name: '총학점', actual: 85, withPlan: 130, required: 130 }]);
});
