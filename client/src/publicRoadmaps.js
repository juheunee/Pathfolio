import { apiRequest, isRoadmapId } from './api.js';

export const authorTypes = { STUDENT: '재학생', ALUMNI: '졸업생', ADMIN: '관리자' };
export const visibilityLabels = { PUBLIC: '전체 공개', ANONYMOUS: '익명 공개', FRIENDS: '친구 공개', PRIVATE: '비공개' };
// 추천 표시는 작성자 역할로 구분: 관리자가 직접 작성한 예시와 학생, 졸업생의 사례
export const recommendLabel = ({ author }) => '추천 · ' + (author.type === 'ADMIN' ? '관리자 작성' : '우수 사례');
export const unavailable = '해당 로드맵을 찾을 수 없거나 조회할 수 없습니다.';

export function publicFilters(params) {
  const filters = new URLSearchParams();
  for (const name of ['primaryTrackId', 'secondaryTrackId', 'jobId']) {
    if (isRoadmapId(params.get(name))) filters.set(name, params.get(name));
  }
  const type = params.get('authorType');
  if (Object.hasOwn(authorTypes, type)) filters.set('authorType', type);
  if (params.get('recommended') === 'true') filters.set('recommended', 'true');
  if (['RECENT', 'IMPORTS'].includes(params.get('sort'))) filters.set('sort', params.get('sort'));
  return filters;
}

// 정렬을 고르지 않으면 추천 로드맵이 먼저 나오는 추천순
export function listQuery(filters, cursor, defaultSort = 'RECOMMENDED', limit = 20) {
  const query = publicFilters(filters);
  if (!query.has('sort')) query.set('sort', defaultSort);
  query.set('limit', String(limit));
  if (cursor) query.set('cursor', cursor);
  return query.toString();
}

export function visibleAuthor({ visibility, author }) {
  const allowed = visibility === 'PUBLIC';
  return {
    type: author?.type,
    displayName: allowed ? author?.displayName : null,
    email: allowed ? author?.email : null,
  };
}

function summary(map) {
  const { id, title, primaryTrack, secondaryTrack, job, visibility, isRecommended,
    recommendationNote, importCount, updatedAt } = map;
  return { id, title, primaryTrack, secondaryTrack, job, visibility, isRecommended,
    recommendationNote, importCount, updatedAt, author: visibleAuthor(map) };
}

export function mergePublic(previous, items) {
  const unique = new Map(previous.map(item => [item.id, item]));
  for (const item of items) {
    if (isRoadmapId(item?.id) && ['PUBLIC', 'ANONYMOUS'].includes(item.visibility)) {
      unique.set(item.id, summary(item));
    }
  }
  return [...unique.values()];
}

// 공개 로드맵 목록 한 쪽 조회. 1·2트랙 조합의 결과가 없으면 2트랙 조건만 빼고 1트랙이 같은 사례를 조회
export async function publicPage(filters, { cursor, sameFirstTrack = false, limit }, auth) {
  const target = publicFilters(filters);
  const hasPair = target.has('primaryTrackId') && target.has('secondaryTrackId');
  if (sameFirstTrack) target.delete('secondaryTrackId');
  const data = await apiRequest('/public/roadmaps?' + listQuery(target, cursor, 'RECOMMENDED', limit), auth);
  auth?.signal?.throwIfAborted();
  if (!Array.isArray(data?.items)) throw new Error('공개 목록 응답을 확인해 주세요.');
  if (!data.items.length && !cursor && hasPair && !sameFirstTrack) {
    return publicPage(filters, { sameFirstTrack: true, limit }, auth);
  }
  const next = data.nextCursor && data.nextCursor !== cursor ? { cursor: data.nextCursor, sameFirstTrack } : null;
  return { items: mergePublic([], data.items), next, sameFirstTrack, total: data.totalCount };
}

// 편집용 보드에 개인 기록이 전달되지 않도록 공유 카드의 표시 필드만 선택한다.
export function sharedCard({ id, termId, kind, courseId, title, customTitle, credits, courseCode, sortOrder }) {
  return { id, termId, kind, courseId, title, customTitle, credits, courseCode, sortOrder };
}

export function publicError(error) {
  return [403, 404].includes(error.status) ? unavailable : '로드맵을 불러오지 못했습니다. 연결 상태를 확인해 주세요.';
}

export async function sharedRoadmap(id, auth) {
  if (!isRoadmapId(id)) throw new Error(unavailable);
  const map = await apiRequest('/shared/roadmaps/' + id, auth);
  if (map?.id !== id || !Array.isArray(map.terms) || !Array.isArray(map.milestones)) {
    throw new Error('공유 상세 응답을 확인해 주세요.');
  }
  return {
    ...summary(map),
    terms: map.terms.map(({ id, planYear, termCode, items }) =>
      ({ id, planYear, termCode, items: Array.isArray(items) ? items.map(sharedCard) : null })),
    milestones: map.milestones,
  };
}

export function watchSharedRoadmap(id, auth, target, { reset, show, fail }) {
  const { document } = target;
  let controller;
  function recheck() {
    controller?.abort();
    reset();
    if (document.hidden) return;
    controller = new AbortController();
    const { signal } = controller;
    sharedRoadmap(id, { ...auth, signal }).then(data => {
      if (!signal.aborted) show(data);
    }).catch(error => {
      if (!signal.aborted && error.status !== 401) fail(error);
    });
  }
  recheck();
  target.addEventListener('focus', recheck);
  document.addEventListener('visibilitychange', recheck);
  return () => {
    controller?.abort();
    target.removeEventListener('focus', recheck);
    document.removeEventListener('visibilitychange', recheck);
  };
}
