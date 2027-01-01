export const days = ['월', '화', '수', '목', '금', '토', '일'];
export const windowRule = { weekdays: [1, 2, 3, 4, 5], start: 540, end: 1080, minimum: 30 };

function displayValue(value) {
  const text = typeof value === 'string' || Number.isFinite(value) ? String(value).trim() : '';
  return /^(null|undefined|nan)$/i.test(text) ? '' : text;
}

export function lessonInfo(item, other) {
  const section = value => {
    const number = displayValue(value);
    return number && !number.endsWith('분반') ? number + '분반' : number;
  };
  const code = displayValue(item.courseCode);
  const mine = section(item.sectionNo);
  const peer = other && section(other.sectionNo);
  const sections = other
    ? [mine && '나 ' + mine, peer && '친구 ' + peer].filter(Boolean).join(' / ')
    : mine;
  return { code, sections, text: [code, sections].filter(Boolean).join(' · ') };
}

export function minutes(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

const pad = n => String(n).padStart(2, '0');
export const clock = n => pad(Math.floor(n / 60)) + ':' + pad(n % 60);
export const range = slot => clock(slot.start) + '–' + clock(slot.end);
export const duration = n => [n >= 60 && Math.floor(n / 60) + '시간', n % 60 && n % 60 + '분'].filter(Boolean).join(' ');
const chronological = (a, b) => a.start - b.start || b.end - a.end;

export function sessions(table, owner) {
  const blocks = [];
  let valid = Array.isArray(table?.items) && table.items.length > 0;
  if (valid) for (const item of table.items) {
    if (!Array.isArray(item?.times) || !item.times.length) {
      valid = false;
      continue;
    }
    for (const time of item.times) {
      const day = time?.dayOfWeek;
      const start = minutes(time?.startTime);
      const end = minutes(time?.endTime);
      if (!Number.isInteger(day) || day < 1 || day > 7 || start === null || end === null || start >= end) {
        valid = false;
        continue;
      }
      blocks.push({ item, owner, day, start, end });
    }
  }
  return { blocks, valid };
}

export function mergeIntervals(slots) {
  const result = [];
  for (const { start, end } of [...slots].sort(chronological)) {
    const last = result.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else result.push({ start, end });
  }
  return result;
}

export function gapsForDay(slots, day, rule = windowRule) {
  const busy = slots.filter(b => b.day === day)
    .map(b => ({ start: Math.max(rule.start, b.start), end: Math.min(rule.end, b.end) }))
    .filter(b => b.start < b.end);
  const gaps = [];
  let cursor = rule.start;
  for (const slot of [...mergeIntervals(busy), { start: rule.end, end: rule.end }]) {
    if (slot.start - cursor >= rule.minimum) {
      gaps.push({ day, start: cursor, end: slot.start, length: slot.start - cursor });
    }
    cursor = slot.end;
  }
  return gaps;
}

export function commonGaps(mine, friend, permissions) {
  if (permissions?.canView !== true || permissions.canCompare !== true ||
      mine?.coverage !== 'COMPLETE' || friend?.coverage !== 'COMPLETE' ||
      !Number.isInteger(mine.academicYear) || mine.academicYear !== friend.academicYear ||
      !mine.termCode || mine.termCode !== friend.termCode) return null;
  const a = sessions(mine);
  const b = sessions(friend);
  if (!a.valid || !b.valid) return null;
  const slots = [...a.blocks, ...b.blocks];
  const gaps = windowRule.weekdays.flatMap(day => gapsForDay(slots, day));
  // 동률이면 요일·시작 시각이 앞선 구간을 대표로 표시한다.
  const longest = gaps.reduce((best, gap) => !best || gap.length > best.length ? gap : best, null);
  return { gaps, longest };
}

export function sharedCourses(mine, friend) {
  const courses = new Map();
  for (const item of mine) {
    const matches = friend.filter(other => item.courseId && item.courseId === other.courseId);
    if (!matches.length) continue;
    const same = matches.find(other => item.sectionId && item.sectionId === other.sectionId);
    if (!courses.has(item.courseId) || same) {
      courses.set(item.courseId, { item, other: same ?? matches[0], sameSection: Boolean(same) });
    }
  }
  return [...courses.values()];
}

// 같은 분반의 같은 회차만 한 블록으로 보여 준다.
export function overlayBlocks(mine, friend) {
  const key = b => [b.item.courseId, b.item.sectionId, b.day, b.start, b.end].join('/');
  const mineKeys = new Set(mine.map(key));
  const friendKeys = new Set(friend.map(key));
  return [
    ...mine.map(b => friendKeys.has(key(b)) ? { ...b, owner: '함께' } : b),
    ...friend.filter(b => !mineKeys.has(key(b))),
  ];
}

// 연결된 겹침 구간 안에서 빈 열을 재사용한다. 두 표 모두 같은 분 단위를 쓴다.
export function lanes(blocks) {
  const result = [];
  let group = [], ends = [];
  function finish() {
    for (const block of group) result.push({ ...block, columns: ends.length });
    group = [];
    ends = [];
  }
  for (const block of [...blocks].sort(chronological)) {
    if (ends.every(end => end <= block.start)) finish();
    const free = ends.findIndex(end => end <= block.start);
    const column = free < 0 ? ends.length : free;
    ends[column] = block.end;
    group.push({ ...block, column });
  }
  finish();
  return result;
}

// 계정과 친구가 바뀌면 상위 라우트의 key가 바뀌어 선택도 새로 시작한다.
export function comparisonView(previous, { mine, friend, access }, result) {
  if (!mine || !friend || !access?.canCompare || mine.academicYear !== friend.academicYear ||
      mine.termCode !== friend.termCode) return { mode: friend ? 'friend' : 'mine' };
  const { academicYear, termCode } = mine;
  const initial = { academicYear, termCode, mode: 'overlay' };
  if (previous?.academicYear !== academicYear || previous.termCode !== termCode) return initial;
  const gap = previous.chosen;
  const chosen = gap && result?.gaps.find(slot =>
    slot.day === gap.day && slot.start === gap.start && slot.end === gap.end);
  return { ...initial, mode: previous.mode, chosen };
}
