import { apiRequest } from './api.js';

const post = (auth, path, inviteCode) => apiRequest(path, {
  ...auth, method: 'POST', body: inviteCode === undefined ? undefined : JSON.stringify({ inviteCode }),
});

export const issueInvite = auth => post(auth, '/me/friend-invites');
export const previewInvite = (auth, code) => post(auth, '/friend-requests/preview', code);
export const sendRequest = (auth, code) => post(auth, '/friend-requests', code);
export const validCode = code => /^[A-Za-z0-9_-]{22}$/.test(code.trim());
export const secondsLeft = (expiresAt, now) => Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));

export function listFriends(auth, view, cursor) {
  const query = new URLSearchParams({ view });
  if (cursor) query.set('cursor', cursor);
  return apiRequest('/me/friends?' + query, auth);
}

// 전체 친구 수와 내 시간표를 볼 수 있는 친구 수. 목록이 나뉘어 와서 끝까지 조회
export async function friendCounts(auth) {
  const items = [];
  let cursor;
  do {
    const page = await listFriends(auth, 'friends', cursor);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return { total: items.length, sharing: items.filter(item => item.timetableSharing.sharingWithFriend).length };
}

// id는 목록의 관계 ID다. user.id는 표시 대상 계정이다.
export function changeRelation(auth, id, action) {
  if (action === 'REMOVE') return apiRequest('/friends/' + id, { ...auth, method: 'DELETE' });
  const path = '/friend-requests/' + id;
  if (action === 'CANCEL') return apiRequest(path, { ...auth, method: 'DELETE' });
  return apiRequest(path, { ...auth, method: 'PATCH', body: JSON.stringify({ status: action }) });
}

export function sharing(auth, id, enabled) {
  const path = '/friends/' + id + '/timetable-sharing';
  return apiRequest(path, enabled === undefined ? auth : {
    ...auth, method: 'PATCH', body: JSON.stringify({ enabled }),
  });
}

export function comparison(state) {
  if (state.canCompare) return '시간표 비교 가능';
  if (state.sharedByFriend && state.sharingWithFriend) return '현재 시간표를 비교할 수 없어요.';
  if (state.sharedByFriend) return '내 시간표도 공유하면 비교할 수 있어요.';
  if (state.sharingWithFriend) return '상대방의 시간표 공유가 필요해요.';
  return '서로 시간표를 공유하면 비교할 수 있어요.';
}

export function sharingSummary(state) {
  const mine = Boolean(state?.sharingWithFriend);
  const peer = Boolean(state?.sharedByFriend);
  const canView = state?.canView === true;
  const canCompare = state?.canCompare === true;
  const key = mine && peer ? (canCompare ? 'mutual' : 'unavailable')
    : mine ? 'mineOnly' : peer ? 'friendOnly' : 'none';
  const badge = key === 'mutual' ? '서로 공유 중'
    : key === 'unavailable' ? '비교 불가'
    : key === 'mineOnly' ? '나만 공유 중'
    : key === 'friendOnly' ? '친구만 공유 중'
    : '서로 비공개';
  return {
    key,
    badge,
    mineLabel: mine ? '내 시간표 공유 중' : '내 시간표 비공개',
    peerLabel: peer ? '친구 시간표 공유 중' : '친구 시간표 비공개',
    accessLabel: canCompare ? '시간표 비교 가능' : canView ? '친구 시간표 조회 가능' : '시간표 조회 불가',
    hint: comparison({ sharingWithFriend: mine, sharedByFriend: peer, canCompare }),
  };
}

export function countLabel(list) {
  if (!list || list.loading || list.error || !list.items?.length) return '';
  return list.nextCursor ? list.items.length + '+' : String(list.items.length);
}

export function friendError(error, invite = false) {
  if (error.status === 401) return '로그인이 만료됐어요. 다시 로그인해 주세요.';
  if (error.status === 403) return '이 계정에서는 친구 기능을 사용할 수 없어요.';
  if (error.status === 429) return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
  if (invite && error.status === 400) return '내 초대 코드로는 친구를 추가할 수 없어요.';
  if (invite && error.status === 404) return '잘못됐거나 만료된 코드예요. 친구에게 코드 재확인을 요청해 주세요.';
  if (invite && error.code === 'STATE_CONFLICT') return '상대가 먼저 요청했어요. 받은 요청을 확인해 주세요.';
  if (invite && error.code === 'ALREADY_EXISTS') return '이미 요청을 보냈거나 친구인 상대예요.';
  if (error.status === 404 || error.status === 409) return '이미 처리된 요청이거나 삭제된 관계예요. 목록을 다시 확인해 주세요.';
  if (!error.status) return '서버에 연결하지 못했어요. 연결 상태를 확인해 주세요.';
  return '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export function refreshOnFocus(target, refresh, invalidate) {
  const { document } = target;
  let timer;
  function schedule() {
    invalidate?.();
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(refresh, 60);
  }
  target.addEventListener('focus', schedule);
  document.addEventListener('visibilitychange', schedule);
  return () => {
    clearTimeout(timer);
    target.removeEventListener('focus', schedule);
    document.removeEventListener('visibilitychange', schedule);
  };
}
