import test from 'node:test';
import assert from 'node:assert/strict';
import { changeRelation, comparison, countLabel, friendCounts, friendError, friendGone, issueInvite, listFriends, refreshOnFocus, previewInvite, secondsLeft, sendRequest, sharing, sharingSummary, validCode } from '../src/friendsApi.js';

const auth = { token: 'test' };
const code = 'aZ_-'.repeat(5) + '01';

function fixture(t, responses) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push([path, options.method ?? 'GET', options.body && JSON.parse(options.body)]);
    const [status, data] = responses.shift();
    return new Response(data && JSON.stringify(data), { status });
  });
  return calls;
}

test('초대 코드는 명시적으로 발급하고 기존 만료 시각을 연장하지 않는다', async t => {
  const invite = { inviteCode: code, expiresAt: new Date(900000).toISOString() };
  const calls = fixture(t, [[201, invite], [200, invite]]);
  assert.deepEqual(await issueInvite(auth), invite);
  const { expiresAt } = await issueInvite(auth);
  assert.equal(secondsLeft(expiresAt, 0), 900);
  assert.equal(secondsLeft(expiresAt, 899999), 1);
  assert.equal(secondsLeft(expiresAt, 900001), 0);
  assert.deepEqual(calls[0], ['/api/v1/me/friend-invites', 'POST', undefined]);
});

test('22자 코드의 형식과 대소문자를 유지하고 미리보기와 전송을 분리한다', async t => {
  assert.ok(validCode(' ' + code + ' '));
  for (const value of ['', code.slice(1), code + 'a', code.replace('_', ' ')]) assert.ok(!validCode(value));
  const calls = fixture(t, [[200, { relation: 'NONE', requestable: true }], [201, { id: '81' }]]);
  assert.ok((await previewInvite(auth, code)).requestable);
  assert.equal(calls.length, 1);
  await sendRequest(auth, code);
  assert.deepEqual(calls, ['/preview', ''].map(s => ['/api/v1/friend-requests' + s, 'POST', { inviteCode: code }]));
});

test('수락·거절은 요청 ID, 취소·친구 삭제는 204 빈 응답을 처리한다', async t => {
  const calls = fixture(t, [[200, {}], [200, {}], [204], [204]]);
  for (const status of ['ACCEPTED', 'REJECTED']) await changeRelation(auth, '81', status);
  assert.equal(await changeRelation(auth, '81', 'CANCEL'), null);
  assert.equal(await changeRelation(auth, '81', 'REMOVE'), null);
  assert.deepEqual(calls, [
    ['/api/v1/friend-requests/81', 'PATCH', { status: 'ACCEPTED' }],
    ['/api/v1/friend-requests/81', 'PATCH', { status: 'REJECTED' }],
    ['/api/v1/friend-requests/81', 'DELETE', undefined],
    ['/api/v1/friends/81', 'DELETE', undefined],
  ]);
});

test('목록 기본 크기를 유지하고 서버 커서를 같은 탭에 전달한다', async t => {
  const calls = fixture(t, [[200, { items: [], nextCursor: '39' }], [200, { items: [], nextCursor: null }]]);
  const first = await listFriends(auth, 'sent');
  await listFriends(auth, 'sent', first.nextCursor);
  assert.deepEqual(calls.map(c => c[0]), ['/api/v1/me/friends?view=sent', '/api/v1/me/friends?view=sent&cursor=39']);
});

test('공유 방향별 문구와 서버 비교 가능 플래그', () => {
  const state = (sharingWithFriend, sharedByFriend, canCompare = false) =>
    comparison({ sharingWithFriend, sharedByFriend, canCompare });
  assert.match(state(false, false), /서로/);
  assert.match(state(true, false), /친구가/);
  assert.match(state(false, true), /내 시간표/);
  assert.match(state(true, true, true), /비교 가능/);
  assert.doesNotMatch(state(true, true), /비교 가능/);

  assert.equal(sharingSummary({ sharingWithFriend: false, sharedByFriend: false, canView: false, canCompare: false }).badge, '시간표 비공개');
  assert.equal(sharingSummary({ sharingWithFriend: true, sharedByFriend: false, canView: false, canCompare: false }).badge, '내 시간표만 공유 중');
  assert.equal(sharingSummary({ sharingWithFriend: false, sharedByFriend: true, canView: true, canCompare: false }).badge, '친구 시간표만 공유 중');
  const mutual = sharingSummary({ sharingWithFriend: true, sharedByFriend: true, canView: true, canCompare: true });
  assert.equal(mutual.badge, '시간표 서로 공유 중');
  const unavailable = sharingSummary({ sharingWithFriend: true, sharedByFriend: true, canView: false, canCompare: false });
  assert.equal(unavailable.key, 'unavailable');
  assert.equal(unavailable.badge, '시간표 서로 공유 중');
  assert.match(unavailable.hint, /비교할 수 없어요/);

  assert.equal(countLabel(null), '');
  assert.equal(countLabel({ items: [], loading: false, error: '' }), '');
  assert.equal(countLabel({ items: [{ id: '1' }], loading: true, error: '' }), '');
  assert.equal(countLabel({ items: [{ id: '1' }], loading: false, error: 'err' }), '');
  assert.equal(countLabel({ items: [{ id: '1' }, { id: '2' }], nextCursor: null, loading: false, error: '' }), '2');
  assert.equal(countLabel({ items: [{ id: '1' }], nextCursor: '1', loading: false, error: '' }), '1+');
});

test('관계 ID로 공유 상태를 확인하고 저장 실패를 호출자에게 전달한다', async t => {
  const calls = fixture(t, [[200, { sharingWithFriend: false }], [500, { error: { code: 'INTERNAL_ERROR' } }]]);
  assert.equal((await sharing(auth, '81')).sharingWithFriend, false);
  await assert.rejects(sharing(auth, '81', true), { status: 500 });
  assert.deepEqual(calls[1], ['/api/v1/friends/81/timetable-sharing', 'PATCH', { enabled: true }]);
});

test('코드 원문을 포함할 수 있는 서버 메시지는 화면에 전달하지 않는다', () => {
  for (const status of [400, 404, 409, 429, 500, 0]) {
    assert.ok(!friendError({ status, message: code }, true).includes(code));
  }
});

test('목록을 끝까지 받은 뒤 그 친구가 없을 때만 끝난 관계로 본다', () => {
  const list = { items: [{ id: '81' }], nextCursor: null, loading: false, error: '' };
  assert.equal(friendGone(list, '81'), false);
  assert.equal(friendGone(list, '82'), true);
  for (const unsure of [undefined, { ...list, loading: true }, { ...list, error: '오류' }, { ...list, nextCursor: '81' }]) {
    assert.equal(friendGone(unsure, '82'), false);
  }
});

test('포커스 복귀 시 목록 한 번으로 공유 철회를 반영하고 이탈하면 구독을 해제한다', async t => {
  const target = Object.assign(new EventTarget(), { document: new EventTarget() });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const items = ['1', '2'].map(id => ({ id, timetableSharing: { canView: false } }));
  const calls = fixture(t, [[200, { items, nextCursor: null }]]);
  let page;
  const unsubscribe = refreshOnFocus(target, () => { page = listFriends(auth, 'friends'); });
  target.dispatchEvent(new Event('focus'));
  target.document.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(100);
  assert.deepEqual((await page).items, items);
  unsubscribe();
  target.dispatchEvent(new Event('focus'));
  t.mock.timers.tick(100);
  assert.equal(calls.length, 1);
});

test('친구 수와 내 시간표를 공유한 친구 수를 마지막 목록까지 센다', async t => {
  const friend = sharingWithFriend => ({ timetableSharing: { sharingWithFriend } });
  const calls = fixture(t, [[200, { items: [friend(true), friend(false)], nextCursor: '7' }], [200, { items: [friend(true)], nextCursor: null }]]);
  assert.deepEqual(await friendCounts(auth), { total: 3, sharing: 2 });
  assert.deepEqual(calls.map(([path]) => path), ['/api/v1/me/friends?view=friends', '/api/v1/me/friends?view=friends&cursor=7']);
});
