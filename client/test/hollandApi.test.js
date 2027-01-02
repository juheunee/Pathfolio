import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSavedResult, loadSavedResult, recommendationRequest, saveResult, sortedScores, toggleKeyword } from '../src/hollandApi.js';

const questions = ['R1', 'R2', 'I1'].map(id => ({ id }));

test('유형별 점수는 추천에 쓴 상위 2개 다음에 점수가 높은 순으로 놓는다', () => {
  const scores = sortedScores({ typeScores: { R: 8, I: 8, A: 4, S: 2, E: 8, C: 6 }, topTypes: [{ code: 'E' }, { code: 'R' }] });
  assert.deepEqual(scores.map(s => s.label), ['진취형', '현실형', '탐구형', '관습형', '예술형', '사회형']);
  assert.deepEqual(scores.filter(s => s.top).map(s => s.code), ['E', 'R']);
});

test('12문항을 다 답해야 요청을 만든다', () => {
  const form = { method: 'QUESTIONNAIRE', answers: { R1: 4, R2: 3 }, selectedTypes: [], keywords: ['APP_SW'] };
  assert.equal(recommendationRequest(form, questions), null);
  assert.deepEqual(recommendationRequest({ ...form, answers: { R1: 4, R2: 3, I1: 5, X: 1 } }, questions),
    { inputMethod: 'QUESTIONNAIRE', answers: { R1: 4, R2: 3, I1: 5 }, keywords: ['APP_SW'] });
});

test('직접 선택은 서로 다른 유형 2개가 있어야 한다', () => {
  const base = { method: 'DIRECT', answers: {}, keywords: [] };
  assert.equal(recommendationRequest({ ...base, selectedTypes: ['A', ''] }, questions), null);
  assert.equal(recommendationRequest({ ...base, selectedTypes: ['A', 'A'] }, questions), null);
  assert.deepEqual(recommendationRequest({ ...base, selectedTypes: ['A', 'I'] }, questions),
    { inputMethod: 'DIRECT', selectedTypes: ['A', 'I'], keywords: [] });
});

test('관심 키워드는 최대 개수까지만 고른다', () => {
  assert.deepEqual(toggleKeyword(['APP_SW'], 'DATA_AI', 2), ['APP_SW', 'DATA_AI']);
  assert.deepEqual(toggleKeyword(['APP_SW', 'DATA_AI'], 'GAME_VR', 2), ['APP_SW', 'DATA_AI']);
  assert.deepEqual(toggleKeyword(['APP_SW', 'DATA_AI'], 'APP_SW', 2), ['DATA_AI']);
});

test('결과는 계정별로 브라우저에 보관하고, 저장소 오류는 무시한다', () => {
  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) };
  const result = { ruleVersion: 'riasec-map-v4', recommendation: null };
  saveResult('7', result, storage, new Date('2026-12-24T00:00:00Z'));
  assert.deepEqual(loadSavedResult('7', storage), { savedAt: '2026-12-24T00:00:00.000Z', result });
  assert.equal(loadSavedResult('8', storage), null);
  clearSavedResult('7', storage);
  assert.equal(loadSavedResult('7', storage), null);
  map.set('pathfolio.holland.9', '{깨진 값');
  assert.equal(loadSavedResult('9', storage), null);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(loadSavedResult('7', broken), null);
  assert.doesNotThrow(() => saveResult('7', result, broken));
});
