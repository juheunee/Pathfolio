import test from 'node:test';
import assert from 'node:assert/strict';
import { createErrorText, firstTrackOptions, lastTracks, rememberTracks, startTracks, startWithTrack } from '../src/newRoadmap.js';

const track = (id, collegeName) => ({ id, name: id + '트랙', department: { collegeName } });
const tracks = [track('1', 'IT공과대학'), track('2', 'IT공과대학'), track('3', '디자인대학')];
const it = { name: '컴퓨터공학부', collegeName: 'IT공과대학' };

test('1트랙은 입학한 단과대학 트랙만, 상상력인재학부와 학적 정보가 없는 계정은 전체에서 고른다', () => {
  assert.deepEqual(firstTrackOptions(tracks, it).map(t => t.id), ['1', '2']);
  assert.equal(firstTrackOptions(tracks, { name: '상상력인재학부', collegeName: '창의융합대학' }).length, 3);
  assert.equal(firstTrackOptions(tracks, null).length, 3);
});

test('마지막으로 본 조합을 미리 고르고, 없으면 학적의 트랙, 둘 다 없으면 비워 둔다', () => {
  const enrolled = { department: it, actualPrimaryTrack: { id: '1' }, actualSecondaryTrack: { id: '2' } };
  assert.deepEqual(startTracks(tracks, enrolled, ['2', '3']), ['2', '3']);
  assert.deepEqual(startTracks(tracks, enrolled, []), ['1', '2']);
  assert.deepEqual(startTracks(tracks, { department: it }, []), ['', '']);
});

test('지금 고를 수 없는 조합은 미리 고르지 않는다', () => {
  const freshman = { department: it };
  assert.deepEqual(startTracks(tracks, freshman, ['3', '1']), ['', '']);
  assert.deepEqual(startTracks(tracks, freshman, ['1', '99']), ['', '']);
  assert.deepEqual(startTracks(tracks, freshman, ['1', '1']), ['', '']);
});

test('트랙 분석에서 열면 보던 트랙을 고를 수 있는 칸에 미리 넣는다', () => {
  assert.deepEqual(startWithTrack(tracks, { department: it }, '2'), ['2', '']);
  assert.deepEqual(startWithTrack(tracks, { department: it }, '3'), ['', '3']);
});

test('본 조합은 계정별로 보관하고, 저장소 오류는 무시한다', () => {
  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  rememberTracks('7', '1', '3', storage);
  assert.deepEqual(lastTracks('7', storage), ['1', '3']);
  assert.deepEqual(lastTracks('8', storage), []);
  map.set('pathfolio.tracks.9', '{깨진 값');
  assert.deepEqual(lastTracks('9', storage), []);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  rememberTracks('7', '1', '2', broken);
  assert.deepEqual(lastTracks('7', broken), []);
});

test('연결이 끊기면 목록을 먼저 확인하도록 안내한다', () => {
  assert.match(createErrorText({ code: 'NETWORK_ERROR', message: 'x' }), /내 로드맵 목록을 확인/);
  assert.equal(createErrorText({ code: 'INTERNAL', message: '서버 오류가 발생했습니다.' }), '서버 오류가 발생했습니다.');
});
