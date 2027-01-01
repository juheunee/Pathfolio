import { apiRequest, getTracks, isRoadmapId } from './api.js';
import { koreanTime } from './koreanTime.js';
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
    backLabel: '게시판',
    backState: { scrollKey: from.key, trail: Array.isArray(from.trail) ? from.trail : [] },
  };
}

export const categories = {
  ACADEMIC: '수강/학업', CAREER: '진로/취업', PROJECT: '프로젝트/스터디', CAMPUS: '학교생활', FREE: '자유게시판',
};

export const reportReasons = { ABUSE: '욕설/비방', SPAM: '광고/도배', PRIVACY: '개인정보 노출', OTHER: '기타' };

export const posts = '/community/posts';
export const lengthOf = text => Array.from(text.trim()).length;

export const date = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});
const thisYearDate = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});

// 글과 댓글의 작성 시각. 일주일 안이면 지난 시간, 그보다 오래된 올해 글은 연도 없이, 작년까지의 글은 연도까지 표시
export function writtenAt(time, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(time)) / 60000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return minutes + '분 전';
  if (minutes < 24 * 60) return Math.floor(minutes / 60) + '시간 전';
  if (minutes < 7 * 24 * 60) return Math.floor(minutes / (24 * 60)) + '일 전';
  const written = new Date(time);
  return (written.getFullYear() === new Date(now).getFullYear() ? thisYearDate : date).format(written);
}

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
  if (!value.trim() || lengthOf(value) > max) throw new Error(name + '은 1~' + max + '자로 입력해 주세요.');
  return value.trim();
}

export function postBody({ trackId, relatedTrackId, category, title, content, courseIds }, editing) {
  if (!isRoadmapId(trackId)) throw new Error('게시판을 선택해 주세요.');
  if (!Object.hasOwn(categories, category)) throw new Error('카테고리를 선택해 주세요.');
  if (relatedTrackId && (!isRoadmapId(relatedTrackId) || trackId === relatedTrackId))
    throw new Error('관련 트랙은 게시판과 다르게 선택해 주세요.');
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

export const appealBody = content => ({ content: required(content, '소명', 500) });

export const targetNames = { POST: '게시글', COMMENT: '댓글' };

const deadline = koreanTime({ month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const until = time => deadline(new Date(time)) + '까지';

// 숨겨진 글 하나의 상태 문구
export function hideText({ state, isAuto, appealUntil }) {
  if (state === 'OPEN') return (isAuto ? '신고가 모여 자동으로 숨겨졌어요. ' : '관리자가 숨겼어요. ') + until(appealUntil) + ' 소명할 수 있어요.';
  return {
    PENDING: '관리자가 소명을 확인하고 있어요.', REJECTED: '소명이 받아들여지지 않았어요.',
    EXPIRED: '소명할 수 있는 기간이 지났어요.', RESTORED: '소명이 받아들여져 다시 보여요.',
  }[state];
}

// 이용 정지 중이 아니고 숨겨진 글과 댓글도 없는 상태. 다시 보이게 된 글은 정상으로 판단
export const canUseCommunity = ({ restrictedUntil, hides }) => !restrictedUntil && hides.every(hide => hide.state === 'RESTORED');

// 커뮤니티 맨 위 안내의 제목과 설명. 숨겨진 글 목록은 접혀 있어 소명 기한과 진행 상태도 설명에 포함. 알릴 내용이 없으면 null
export function noticeText({ restrictedUntil, warning, hides }) {
  const hidden = hides.filter(hide => hide.state !== 'RESTORED');
  if (!restrictedUntil && !hidden.length) return hides.length ? { title: '소명 결과가 나왔어요', detail: '숨겨졌던 글이 다시 보여요.' } : null;
  const names = Object.keys(targetNames).filter(type => hidden.some(hide => hide.targetType === type)).map(type => targetNames[type]);
  const [nearest] = hidden.filter(hide => hide.state === 'OPEN').map(hide => hide.appealUntil).sort();
  const pending = hidden.find(hide => hide.state === 'PENDING');
  const detail = [
    restrictedUntil ? '글과 댓글을 쓰거나 고칠 수 없어요.' : warning && '한 번 더 숨겨지면 ' + warning.nextRestrictDays + '일 동안 글과 댓글을 쓸 수 없어요.',
    nearest ? until(nearest) + ' 소명할 수 있어요.' : pending && hideText(pending),
  ].filter(Boolean).join(' ');
  return { title: restrictedUntil ? until(restrictedUntil) + ' 이용이 정지됐어요' : '내 ' + names.join('과 ') + '이 숨겨졌어요',
    detail: detail || hideText(hidden[0]) };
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
