import test from 'node:test';
import assert from 'node:assert/strict';
import { commonGaps, comparisonView, gapsForDay, lanes, lessonInfo, mergeIntervals, minutes, overlayBlocks, sessions, sharedCourses } from '../src/timetable.js';
import { loadTimetable } from '../src/timetableApi.js';

test('수업 표시는 코드와 분반 원문을 보존하고 누락된 값과 내부 ID를 제외한다', () => {
  const info = (courseCode, sectionNo) => lessonInfo({ courseCode, sectionNo, courseId: '9', sectionId: '7' }).text;
  assert.equal(info('GEN0736', '01'), 'GEN0736 · 01분반');
  assert.equal(info('GEN0736', null), 'GEN0736');
  assert.equal(info(undefined, '01분반'), '01분반');
  assert.equal(info(' ', 'A'), 'A분반');
  assert.equal(info(null, undefined), '');
  assert.equal(info('null', NaN), '');
  assert.equal(info('undefined', 'NaN'), '');
  assert.equal(lessonInfo({}, { sectionNo: '03' }).text, '친구 03분반');
});

const access = { canCompare: true, canView: true };
const table = (dayOfWeek = 1, startTime = '09:00', endTime = '10:15') => ({
  academicYear: 2026, termCode: '2', coverage: 'COMPLETE',
  items: [{ courseId: '1', sectionId: '3', times: [{ dayOfWeek, startTime, endTime }] }],
});
const blocks = pairs => pairs.map(([start, end]) => ({ day: 1, start, end }));

test('서울 시각과 월~일을 검증하고 누락·역전·잘못된 입력은 계산하지 않는다', () => {
  assert.equal(minutes('09:15'), 555);
  for (const invalid of ['24:00', '08:60', '9:00', '', null, 930]) assert.equal(minutes(invalid), null);
  assert.equal(sessions(table(7)).blocks[0].day, 7);
  for (const bad of [table(8), table(0), table(1, '11:15'), table(1, '10:15'), table(2, 'x')]) {
    assert.equal(commonGaps(table(), bad, access), null);
  }
  const incomplete = table();
  incomplete.items.push({ times: [] });
  assert.equal(sessions(incomplete).blocks.length, 1);
  assert.equal(commonGaps(incomplete, table(), access), null);
});

test('제시한 월요일 예시의 60분, 30분, 90분과 월요일 최장 구간', () => {
  const slots = blocks([[540, 630], [780, 870], [600, 720], [900, 990]]);
  const gaps = gapsForDay(slots, 1);
  assert.deepEqual(gaps.map(g => [g.start, g.end, g.length]), [[720, 780, 60], [870, 900, 30], [990, 1080, 90]]);
  const mine = table(1, '09:00', '10:30');
  const friend = table(1, '10:00', '12:00');
  mine.items[0].times.push({ dayOfWeek: 1, startTime: '13:00', endTime: '14:30' });
  friend.items[0].times.push({ dayOfWeek: 1, startTime: '15:00', endTime: '16:30' });
  for (const dayOfWeek of [2, 3, 4, 5]) {
    mine.items[0].times.push({ dayOfWeek, startTime: '09:00', endTime: '18:00' });
  }
  assert.deepEqual(commonGaps(mine, friend, access), { gaps, longest: gaps[2] });
});

test('정렬과 포함·연속 수업을 합치고 범위 밖과 29분은 제외한다', () => {
  const slots = blocks([[615, 690], [480, 615], [550, 590], [719, 900], [930, 1200]]);
  assert.deepEqual(mergeIntervals(slots)[0], { start: 480, end: 690 });
  assert.deepEqual(gapsForDay(slots, 1), [{ day: 1, start: 900, end: 930, length: 30 }]);
  assert.equal(gapsForDay(slots, 2)[0].length, 540);
});

test('한 명만 수업이 있는 요일과 둘 다 비어 있는 요일, 최장 동률은 빠른 요일 우선', () => {
  const result = commonGaps(table(), table(2), access);
  assert.equal(result.gaps[0].start, 615);
  assert.equal(result.longest.day, 3);
  assert.equal(result.longest.length, 540);
  assert.equal(result.gaps.length, 5);
});

test('평일 수업이 가득 차면 계산 불가와 달리 빈 결과를 반환한다', () => {
  const full = table();
  full.items[0].times = [1, 2, 3, 4, 5].map(dayOfWeek => ({ dayOfWeek, startTime: '08:00', endTime: '20:00' }));
  assert.deepEqual(commonGaps(full, table(), access), { gaps: [], longest: null });
});

test('권한·학년도·학기·양쪽 완전성이 모두 필요하다', () => {
  for (const flag of ['canCompare', 'canView']) assert.equal(commonGaps(table(), table(), { ...access, [flag]: false }), null);
  for (const patch of [{ coverage: 'EMPTY' }, { coverage: 'UNKNOWN' }, { coverage: 'PARTIAL' },
    { academicYear: 2025 }, { termCode: '1' }, { items: [] }]) {
    const other = { ...table(), ...patch };
    assert.equal(commonGaps(table(), other, access), null);
    assert.equal(commonGaps(other, table(), access), null);
  }
});

test('과목과 분반 ID로 판정하고 주 2회 수업은 한 과목으로 센다', () => {
  const a = table().items[0];
  a.times.push(table(4).items[0].times[0]);
  assert.equal(sessions({ items: [a] }).blocks.length, 2);
  const result = sharedCourses([a], [a]);
  assert.equal(result.length, 1);
  assert.ok(result[0].sameSection);
  assert.equal(sharedCourses([a], [{ ...a, sectionId: '7' }])[0].sameSection, false);
  assert.deepEqual(sharedCourses([a], [{ ...a, courseId: '2' }]), []);
});

test('겹친 블록은 다른 열, 연속 블록은 같은 열을 쓴다', () => {
  const placed = lanes(blocks([[540, 630], [600, 720], [630, 660], [720, 740]]));
  assert.deepEqual(placed.map(b => [b.column, b.columns]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
});

test('같은 분반의 같은 회차만 함께 표시하고 동시간 다른 수업은 유지한다', () => {
  const a = sessions(table(), '나').blocks;
  const b = sessions(table(), '친구').blocks;
  assert.deepEqual(overlayBlocks(a, b).map(x => x.owner), ['함께']);
  b[0].item.sectionId = '12';
  assert.deepEqual(overlayBlocks(a, b).map(x => x.owner), ['나', '친구']);
});

test('권한 조회 실패 시 친구 시간표를 반환하지 않는다', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 }));
  await assert.rejects(loadTimetable({}, '81'), { status: 404 });
});

test('관계 ID로 조회하고 포커스 재확인 시 철회된 시간표를 재사용하지 않는다', async t => {
  const urls = [];
  let state = access;
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    return Response.json(url.endsWith('sharing') ? state : table());
  });
  await loadTimetable({}, '81');
  assert.deepEqual(urls, ['/api/v1/friends/81/timetable-sharing', '/api/v1/friends/81/timetable', '/api/v1/me/timetable']);
  await loadTimetable({}, '81');
  assert.equal(urls.length, 6);
  state = { canCompare: false, canView: true };
  const single = await loadTimetable({}, '81');
  assert.ok(single.friend && !single.mine);
  state = { canCompare: false, canView: false };
  assert.deepEqual(await loadTimetable({}, '81'), { access: state });
  assert.equal(urls.length, 9);
  assert.deepEqual(await loadTimetable({}, '../bad'), { unavailable: true });
});

test('복귀 후 같은 학기와 요일·시작·종료가 같은 공강만 최신 결과에서 복원한다', () => {
  const pair = { mine: table(), friend: table(), access };
  const result = commonGaps(pair.mine, pair.friend, access);
  const chosen = result.gaps[1];
  for (const mode of ['side', 'overlay']) {
    const view = { ...comparisonView(null, pair, result), mode, chosen: { ...chosen } };
    const restored = comparisonView(view, pair, result);
    assert.equal(restored.mode, mode);
    assert.equal(restored.chosen, chosen);
    for (const key of ['day', 'start', 'end']) {
      const changed = { ...chosen, [key]: chosen[key] + 1 };
      assert.equal(comparisonView(view, pair, { gaps: [changed] }).chosen, undefined);
    }
    assert.equal(comparisonView(view, pair, null).chosen, undefined);
    assert.deepEqual(comparisonView(view, { access: { canView: false } }), { mode: 'mine' });
    assert.deepEqual(comparisonView(view, { friend: table(), access: { canCompare: false } }), { mode: 'friend' });
    for (const change of [{ academicYear: 2027 }, { termCode: '1' }]) {
      const next = comparisonView({ ...view, ...change }, pair, result);
      assert.equal(next.mode, 'overlay');
      assert.equal(next.chosen, undefined);
    }
  }
});
