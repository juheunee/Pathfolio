// 유사 이수 학생 과목 추천(RECO-02) 단위 테스트(DB 없이)
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_COURSE_COUNT, MIN_PEERS, TOP_COURSES, TOP_PEERS, groupCourses, jaccard, similarCourses } from "../src/similar-courses.js";

const set = (...ids) => new Set(ids);
const peersOf = (...lists) => new Map(lists.map((list, i) => [i + 1, new Set(list)]));
const MINE = set(1, 2, 3, 4, 5);

test("자카드 유사도: 겹치는 과목 ÷ 합친 과목", () => {
  assert.equal(jaccard(set(1, 2, 3), set(2, 3, 4)), 2 / 4);
  assert.equal(jaccard(set(1), set(2)), 0);
  assert.equal(jaccard(set(), set()), 0);
});

test("재수강으로 같은 과목이 두 번 있어도 한 번으로 묶음", () => {
  const map = groupCourses([{ accountId: 1, courseId: 7 }, { accountId: 1, courseId: 7 }, { accountId: 2, courseId: 8 }]);
  assert.deepEqual([...map.get(1)], [7]);
  assert.equal(map.size, 2);
});

test("내 이수 과목이 5개 미만이면 계산하지 않음", () => {
  const r = similarCourses(set(1, 2, 3, 4), peersOf(...Array(8).fill([1, 2, 3, 9])));
  assert.equal(r.reason, "FEW_COURSES");
  assert.deepEqual(r.items, []);
});

test("겹치는 학생이 5명 미만이면 숨김, 안 겹치는 학생은 세지 않음", () => {
  const r = similarCourses(MINE, peersOf([1, 2, 9], [1, 9], [2, 9], [3, 9], [10, 11], [12]));
  assert.equal(r.reason, "FEW_PEERS");
  assert.equal(r.peerCount, MIN_PEERS - 1);
  assert.deepEqual(r.items, []);
});

test("비슷한 학생들이 많이 들은 과목 순, 이미 들은 과목과 1명만 들은 과목 제외", () => {
  const r = similarCourses(MINE, peersOf([1, 2, 3, 4, 20, 21], [1, 2, 3, 20, 21], [1, 2, 20], [1, 3, 20, 22], [2, 4, 21, 23], [5, 24]));
  assert.equal(r.reason, null);
  assert.equal(r.peerCount, 6);
  assert.deepEqual(r.items.map((i) => [i.courseId, i.count]), [[20, 4], [21, 3]]);
  assert.equal(r.items[0].ratio, Math.round((4 / 6) * 100) / 100);
  assert.ok(r.items.every((i) => i.count >= MIN_COURSE_COUNT && !MINE.has(i.courseId)));
});

test("가장 비슷한 10명만 쓰고 추천은 5개까지", () => {
  // 11번째 학생(가장 덜 비슷함)만 들은 과목 99 는 세지 않음
  const close = Array.from({ length: TOP_PEERS }, () => [1, 2, 3, 4, 5, 30, 31, 32, 33, 34, 35]);
  const r = similarCourses(MINE, peersOf(...close, [1, 99]));
  assert.equal(r.peerCount, TOP_PEERS);
  assert.equal(r.items.length, TOP_COURSES);
  assert.ok(!r.items.some((i) => i.courseId === 99));
  // 인원이 같으면 과목 번호 순(결과가 매번 같음)
  assert.deepEqual(r.items.map((i) => i.courseId), [30, 31, 32, 33, 34]);
});

test("대표 로드맵에 이미 계획한 과목은 추천에서 빼고 뺀 개수를 알려 줌, 비슷한 학생 고르기에는 영향 없음", () => {
  const peers = peersOf([1, 2, 3, 4, 20, 21], [1, 2, 3, 20, 21], [1, 2, 20], [1, 3, 20, 22], [2, 4, 21, 23], [5, 24]);
  const r = similarCourses(MINE, peers, set(20));
  assert.equal(r.peerCount, 6);
  assert.equal(r.plannedExcluded, 1);
  assert.deepEqual(r.items.map((i) => [i.courseId, i.count]), [[21, 3]]);
  assert.equal(similarCourses(MINE, peers).plannedExcluded, 0);
});

test("교양필수처럼 추천하지 않는 과목은 빼고 다음 과목을 추천, 뺀 개수에는 넣지 않음", () => {
  const peers = peersOf([1, 2, 3, 4, 20, 21], [1, 2, 3, 20, 21], [1, 2, 20], [1, 3, 20, 22], [2, 4, 21, 23], [5, 24]);
  const r = similarCourses(MINE, peers, new Set(), set(20));
  assert.deepEqual(r.items.map((i) => i.courseId), [21]);
  assert.equal(r.plannedExcluded, 0);
});
