import { isRoadmapId } from './api.js';
import { searchCourses } from './courseApi.js';
import { courseSummary } from './courseSearch.js';

export const MAX_COURSE_TAGS = 5;

export function normalizeCourseTag(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id != null ? String(raw.id) : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!isRoadmapId(id) || !name) return null;
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  const credits = Number.isFinite(raw.credits) && raw.credits >= 0 ? raw.credits : null;
  return { id, code, name, credits };
}

export function normalizeCourseTags(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const tag = normalizeCourseTag(item);
    if (!tag || seen.has(tag.id)) continue;
    seen.add(tag.id);
    result.push(tag);
    if (result.length >= MAX_COURSE_TAGS) break;
  }
  return result;
}

export function addCourseTag(selected, rawCourse) {
  const tag = normalizeCourseTag(rawCourse);
  if (!tag) return { items: selected, error: '교과목 정보를 확인할 수 없습니다.' };
  if (selected.some(item => item.id === tag.id)) {
    return { items: selected, error: '이미 선택한 교과목입니다.' };
  }
  if (selected.length >= MAX_COURSE_TAGS) {
    return { items: selected, error: `관련 교과목은 최대 ${MAX_COURSE_TAGS}개까지 선택할 수 있습니다.` };
  }
  return { items: [...selected, tag], error: '' };
}

export function removeCourseTag(selected, courseId) {
  const target = String(courseId);
  return selected.filter(item => item.id !== target);
}

export function sameCourseTagIds(first = [], second = []) {
  if (first.length !== second.length) return false;
  return first.every((item, index) => item.id === second[index]?.id);
}

export function splitVisibleTags(tags, limit = 3) {
  const items = normalizeCourseTags(tags);
  return {
    visible: items.slice(0, limit),
    hiddenCount: Math.max(0, items.length - limit),
  };
}

export function courseTagMeta(course) {
  const summary = courseSummary(course);
  const parts = [];
  if (typeof course?.code === 'string' && course.code.trim()) parts.push(course.code.trim());
  if (Number.isFinite(course?.credits) && course.credits >= 0) parts.push(`${course.credits}학점`);
  if (summary.category) parts.push(summary.category);
  if (summary.tracks) parts.push(summary.tracks);
  return parts.join(' · ');
}

export function mapCourseSearchItems(page) {
  if (!Array.isArray(page?.items)) throw new Error('교과목 검색 응답을 확인해 주세요.');
  const seen = new Set();
  const items = [];
  for (const raw of page.items) {
    const tag = normalizeCourseTag(raw);
    if (!tag || seen.has(tag.id)) continue;
    seen.add(tag.id);
    items.push({ ...raw, ...tag, meta: courseTagMeta(raw) });
  }
  return items;
}

// 별도 단건 교과목 API가 없으므로 GET /api/v1/courses 검색 결과에서 정확한 course.id로 일치시킨다.
export async function findExactCourseByTag(auth, tag, signal) {
  const targetId = tag?.id != null ? String(tag.id) : '';
  if (!isRoadmapId(targetId)) return null;
  const queries = [...new Set([tag.code?.trim(), tag.name?.trim()].filter(Boolean))];
  for (const query of queries) {
    let cursor = null;
    for (let pageCount = 0; pageCount < 5; pageCount++) {
      const page = await searchCourses(auth, { query }, cursor, signal);
      if (!Array.isArray(page?.items)) throw new Error('교과목 조회 응답을 확인해 주세요.');
      const match = page.items.find(item => String(item?.id) === targetId);
      if (match) return match;
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
  }
  return null;
}

// 이전 검색 요청이 늦게 도착해 최신 검색 결과를 덮어쓰지 않도록 순번과 AbortController로 보호한다.
export function createLatestSearch(fetcher = searchCourses) {
  let seq = 0;
  let controller = null;
  return {
    cancel() {
      seq += 1;
      controller?.abort();
      controller = null;
    },
    async run(auth, query) {
      const current = ++seq;
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const trimmed = query.trim();
      if (!trimmed) return { stale: false, items: [] };
      try {
        const page = await fetcher(auth, { query: trimmed }, null, signal);
        if (signal.aborted || current !== seq) return { stale: true };
        return { stale: false, items: mapCourseSearchItems(page) };
      } catch (error) {
        if (signal.aborted || current !== seq || error?.status === 401) return { stale: true };
        return { stale: false, error };
      }
    },
  };
}

