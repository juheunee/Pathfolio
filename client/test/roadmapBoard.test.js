import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard, courseCredits, itemLabel } from '../src/roadmapBoard.js';

const term = (id, termCode, planYear = 1, items = []) => ({ id, termCode, planYear, items });
const slots = board => board.years.flatMap(year => year.columns.flat());

test('missing regular semesters have display slots without fabricated IDs', () => {
  const board = buildBoard([term('31', '2', 3)]);
  assert.equal(board.years.length, 4);
  assert.deepEqual(slots(board).map(s => s.code), ['1', '2', '1', '2', '1', '2', '1', '2']);
  assert.deepEqual(slots(board).filter(s => s.term).map(s => s.term.id), ['31']);
  assert.deepEqual(slots(board)[5].term.items, []);
});

test('additional semesters use roadmap order regardless of response order', () => {
  const terms = [term('5', 'SANGSANG'), term('4', 'WINTER'), term('8', '2', 2),
    term('2', 'SUMMER'), term('3', '2'), term('1', '1')];
  assert.deepEqual(slots(buildBoard(terms)).filter(s => s.term).map(s => s.term.id), ['1', '2', '3', '4', '5', '8']);
});

test('card order is stable by sortOrder and numeric ID and leaves the response intact', () => {
  const items = ['10', '2', '5'].map(id => ({ id, termId: '1', sortOrder: id === '5' ? 0 : 1 }));
  const [slot] = slots(buildBoard([term('1', '1', 1, items)]));
  assert.deepEqual(slot.term.items.map(item => item.id), ['5', '2', '10']);
  assert.deepEqual(items.map(item => item.id), ['10', '2', '5']);
});

test('invalid terms, duplicate IDs and misplaced cards cannot overwrite or double-count plans', () => {
  const card = { id: '3', termId: '1', kind: 'COURSE', credits: 3 };
  const board = buildBoard([null, term('1', '1', 1, [card, null, card, { id: '9' }]),
    term('2', '2', 1, [card]), term('1', '2', 2), term('8', '1')]);
  const [first, second] = slots(board);
  assert.deepEqual(first.term.items, [card]);
  assert.equal(first.term.incomplete, true);
  assert.deepEqual(second.term.items, []);
  assert.equal(board.issues.length, 3);
});

test('only course cards count towards planned credits, including completed plans', () => {
  const cards = ['COURSE', 'EXTRACURRICULAR', 'ACADEMIC_PROGRAM', 'EXTERNAL', 'OTHER']
    .map(kind => ({ kind, credits: 3, isCompleted: true }));
  assert.deepEqual(cards.map(c => itemLabel(c.kind)), ['교과', '비교과', '학사 프로그램', '교외활동', '유형 확인 필요']);
  assert.equal(courseCredits(cards), 3);
  assert.equal(courseCredits([]), 0);
  assert.equal(courseCredits([...cards, { kind: 'COURSE', credits: null }]), null);
});
