import { apiRequest, getTracks, isRoadmapId } from './api.js';
import { publicFilters, publicPage } from './publicRoadmaps.js';

export function roadmapPath(selected, related, kind) {
  const filters = new URLSearchParams();
  if (selected !== 'all') filters.set('primaryTrackId', selected);
  if (related) filters.set('secondaryTrackId', related);
  if (kind === 'recommended') filters.set('recommended', 'true');
  if (kind === 'alumni') filters.set('authorType', 'ALUMNI');
  const query = publicFilters(filters).toString();
  return '/public/roadmaps' + (query ? '?' + query : '');
}

export function emptyFeed(page, params) {
  return page?.items.length === 0 && !['query', 'category', 'cursor'].some(key => params.get(key));
}

const recommendedLimit = 3;
const alumniDisplayLimit = 3;
const alumniFetchLimit = recommendedLimit + alumniDisplayLimit;

export function caseItems(items = [], excluded) {
  if (!excluded) return items.filter(item => item.isRecommended === true).slice(0, recommendedLimit);
  const seen = new Set(excluded.map(item => item.id));
  return items.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).slice(0, alumniDisplayLimit);
}

export function roadmapReturn(from, query) {
  if (from?.pathname !== '/community' || typeof from.search !== 'string' ||
      (from.search && !from.search.startsWith('?')) || typeof from.key !== 'string' || !from.key) {
    return { back: '/public/roadmaps' + (query ? '?' + query : '') };
  }
  const params = feedParams(new URLSearchParams(from.search));
  return {
    back: '/community' + (params.size ? '?' + params : ''),
    backLabel: '커뮤니티로 돌아가기',
    backState: { scrollKey: from.key, trail: Array.isArray(from.trail) ? from.trail : [] },
  };
}

export const categories = {
  ACADEMIC: '수강·학업', CAREER: '진로·취업', PROJECT: '프로젝트·스터디', CAMPUS: '학교생활', FREE: '자유게시판',
};

export const reportReasons = { ABUSE: '욕설/비방', SPAM: '광고/도배', PRIVACY: '개인정보 노출', OTHER: '기타' };

export const posts = '/community/posts';
export const lengthOf = text => Array.from(text.trim()).length;
export const currentTrack = (profile, params) => params.get('trackId') ?? profile.actualPrimaryTrack?.id ?? 'all';
export const mayEdit = item => item?.isMine === true && item.canEdit === true;
export const mayDelete = item => item?.isMine === true && item.canDelete === true;

export function feedParams(params, changes = {}) {
  const next = new URLSearchParams();
  const values = { ...Object.fromEntries(params), ...changes };
  if ('trackId' in changes && values.trackId === values.relatedTrackId) delete values.relatedTrackId;
  if (Object.keys(changes).some(key => key !== 'cursor')) delete values.cursor;
  for (const key of ['trackId', 'category', 'relatedTrackId', 'query', 'cursor']) {
    const value = values[key]?.trim();
    if (value) next.set(key, value);
  }
  return next;
}

export function feedPath(params) {
  const query = feedParams(params);
  if (query.get('trackId') === 'all') query.set('limit', '10');
  return posts + (query.size ? '?' + query : '');
}

function required(value, name, max) {
  if (!value.trim() || lengthOf(value) > max) throw new Error(name + ' 입력 범위는 1~' + max + '자입니다.');
  return value.trim();
}

export function postBody({ trackId, relatedTrackId, category, title, content, courseIds }, editing) {
  if (!isRoadmapId(trackId)) throw new Error('게시할 트랙을 선택해 주세요.');
  if (!Object.hasOwn(categories, category)) throw new Error('카테고리를 선택해 주세요.');
  if (relatedTrackId && (!isRoadmapId(relatedTrackId) || trackId === relatedTrackId))
    throw new Error('관련 트랙은 게시 대상과 다르게 선택해 주세요.');
  let validatedCourseIds;
  if (courseIds !== undefined) {
    if (!Array.isArray(courseIds)) throw new Error('관련 교과목 형식을 확인해 주세요.');
    if (courseIds.length > 5) throw new Error('관련 교과목은 최대 5개까지 선택할 수 있습니다.');
    const normalized = courseIds.map(id => String(id));
    if (!normalized.every(isRoadmapId)) throw new Error('올바르지 않은 교과목이 포함되어 있습니다.');
    if (new Set(normalized).size !== normalized.length) throw new Error('같은 교과목을 중복 선택할 수 없습니다.');
    if (editing || normalized.length > 0) validatedCourseIds = normalized;
  }
  return {
    ...(!editing && { trackId }),
    category,
    relatedTrackId: relatedTrackId || null,
    title: required(title, '제목', 100),
    content: required(content, '본문', 5000),
    ...(validatedCourseIds !== undefined && { courseIds: validatedCourseIds }),
  };
}

export const commentBody = content => ({ content: required(content, '댓글', 1000) });

export function reportBody(target, reason, detail) {
  if (!Object.hasOwn(reportReasons, reason)) throw new Error('신고 사유를 선택해 주세요.');
  if (!detail.trim() && reason !== 'OTHER') return { ...target, reason };
  return { ...target, reason, detail: required(detail, '자세한 내용', 300) };
}

function activeAuth({ token, onUnauthenticated }, signal) {
  return { token, onUnauthenticated: () => {
    if (!signal?.aborted) onUnauthenticated?.();
  } };
}

export async function readCommunity(path, credentials, signal) {
  const auth = activeAuth(credentials, signal);
  if (path.startsWith('/public/roadmaps?')) {
    const filters = new URLSearchParams(path.split('?')[1]);
    const limit = filters.get('authorType') === 'ALUMNI' ? alumniFetchLimit : recommendedLimit;
    return publicPage(filters, { limit }, { ...auth, signal });
  }
  const data = path === '/tracks' ? await getTracks(auth.token, auth.onUnauthenticated, signal)
    : await apiRequest(path, { ...auth, signal });
  if (path === '/community/status') return data;
  const id = path.match(/^\/community\/posts\/(\d+)$/)?.[1];
  const validItem = item => isRoadmapId(item?.id) && typeof item.author?.displayName === 'string'
    && Number.isFinite(Date.parse(item.createdAt));
  const validPost = item => validItem(item) && item.track?.name && typeof item.title === 'string'
    && Number.isInteger(item.commentCount);
  const validRow = path === '/tracks' ? item => isRoadmapId(item?.id) && typeof item.name === 'string'
    : path.endsWith('/comments') ? item => validItem(item) && typeof item.content === 'string'
    : item => validPost(item) && typeof item.preview === 'string';
  if (id ? !validPost(data) || data.id !== id || typeof data.content !== 'string'
    : !Array.isArray(data?.items) || !data.items.every(validRow)) {
    throw new Error('응답 형식을 확인할 수 없습니다.');
  }
  return data;
}

export async function loadLatest(path, auth, signal, publish) {
  try {
    const data = await readCommunity(path, auth, signal);
    if (!signal.aborted) publish({ data });
  } catch (error) {
    if (!signal.aborted && error.status !== 401) publish({ error });
  }
}

export async function writeCommunity(path, method, body, auth, signal) {
  const data = await apiRequest(path, { ...activeAuth(auth, signal), method, signal, body: JSON.stringify(body) });
  if (method !== 'DELETE' && !isRoadmapId(data?.id)) throw new Error('저장 결과를 확인할 수 없습니다.');
  return data;
}
