import { apiRequest, isRoadmapId } from './api.js';
import { refreshOnFocus } from './friendsApi.js';

export const friendsPath = '/community/friends';
export const friendMapsPath = id => isRoadmapId(id) ? friendsPath + '/' + id + '/roadmaps' : friendsPath;

export function friendLabel(state, viewerId, friendshipId) {
  if (!isRoadmapId(viewerId) || !isRoadmapId(friendshipId) ||
      state?.viewerId !== viewerId || state.friendshipId !== friendshipId) return null;
  const label = typeof state.label === 'string' ? state.label.trim() : '';
  return label && Array.from(label).length <= 100 && !/[\u0000-\u001f\u007f]/.test(state.label) ? label : null;
}

// 목록 API가 관계를 다시 확인하기 전에는 이전 이름을 표시하지 않는다.
export function friendRoadmapTitle(label, status) {
  return label && (status === 'ready' || status === 'more') ? label + '님의 로드맵' : '친구의 로드맵';
}

export const isFriendMapVisibility = visibility => visibility === 'PUBLIC' || visibility === 'FRIENDS';

export async function friendPage(auth, id, cursor) {
  if (!isRoadmapId(id)) throw new Error('잘못된 관계 ID');
  const query = new URLSearchParams({ limit: '20' });
  if (cursor) query.set('cursor', cursor);
  const page = await apiRequest('/friends/' + id + '/roadmaps?' + query, auth);
  if (!Array.isArray(page?.items) || (page.nextCursor !== null && !isRoadmapId(page.nextCursor))) {
    throw new Error('친구 로드맵 응답을 확인해 주세요.');
  }
  const items = page.items.filter(item => isFriendMapVisibility(item?.visibility) && isRoadmapId(item.id))
    .map(({ id, title, visibility, primaryTrack, secondaryTrack, job, updatedAt }) =>
      ({ id, title, visibility, primaryTrack, secondaryTrack, job, updatedAt }));
  return { items, nextCursor: page.nextCursor === cursor ? null : page.nextCursor };
}

// 친구·계정별로 요청을 분리한다. 재확인에 실패하면 이전 페이지도 표시하지 않는다.
export function watchFriendMaps(target, auth, id, publish) {
  let controller;
  const items = new Map();
  function reset() {
    controller?.abort();
    items.clear();
    publish({ status: 'loading' });
  }
  async function load(cursor) {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    if (!cursor) items.clear();
    publish({ status: cursor ? 'more' : 'loading', items: [...items.values()] });
    try {
      const page = await friendPage({
        token: auth.token, signal,
        onUnauthenticated: () => { if (!signal.aborted) auth.onUnauthenticated?.(); },
      }, id, cursor);
      if (signal.aborted) return;
      for (const item of page.items) items.set(item.id, item);
      publish({ status: 'ready', items: [...items.values()], nextCursor: page.nextCursor });
    } catch (error) {
      if (signal.aborted || error.status === 401) return;
      items.clear();
      publish([403, 404].includes(error.status) ? { status: 'denied' } : { status: 'failed', more: !!cursor });
    }
  }
  const unsubscribe = refreshOnFocus(target, () => load(), reset);
  if (!target.document.hidden) load();
  return { load, stop() { unsubscribe(); controller?.abort(); } };
}
