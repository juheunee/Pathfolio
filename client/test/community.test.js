import test from 'node:test';
import assert from 'node:assert/strict';
import {
  commentBody, currentTrack, feedParams, feedPath, lengthOf, loadLatest,
  appealBody, canUseCommunity, hideText, mayDelete, mayEdit, noticeText, postBody, posts, readCommunity, reportBody, writeCommunity, writtenAt,
} from '../src/communityApi.js';

const params = query => new URLSearchParams(query);
const draft = { trackId: '1', category: 'ACADEMIC', title: ' 질문 ', content: ' 내용 ', relatedTrackId: '2' };

test('기본 피드는 실제 1트랙, 미배정은 전체, URL 선택 우선', () => {
  const profile = { actualPrimaryTrack: { id: '1' }, actualSecondaryTrack: { id: '2' } };
  assert.equal(currentTrack(profile, params()), '1');
  assert.equal(currentTrack({}, params()), 'all');
  assert.equal(currentTrack(profile, params('trackId=all')), 'all');
  assert.equal(currentTrack(profile, params('trackId=4')), '4');
  assert.equal(feedPath(params()), posts);
});

test('작성 시각은 일주일 안이면 지난 시간, 올해면 연도 없이, 작년 이전이면 연도까지 표시', () => {
  const at = (...parts) => new Date(...parts).toISOString();
  const now = new Date(2027, 0, 20, 12, 0).getTime();
  const cases = [[at(2027, 0, 20, 11, 59, 40), '방금 전'], [at(2027, 0, 20, 11, 1), '59분 전'], [at(2027, 0, 19, 12, 1), '23시간 전'],
    [at(2027, 0, 19, 12, 0), '1일 전'], [at(2027, 0, 13, 12, 1), '6일 전'], [at(2027, 0, 13, 12, 0), '1. 13. 12:00'],
    [at(2027, 0, 5, 14, 35), '1. 5. 14:35'], [at(2026, 11, 5, 21, 14), '2026. 12. 05. 21:14']];
  for (const [time, expected] of cases) assert.equal(writtenAt(time, now), expected);
  // 해가 바뀐 직후에도 일주일 안이면 지난 시간으로 표시
  assert.equal(writtenAt(at(2026, 11, 30, 12, 0), new Date(2027, 0, 2, 12, 0).getTime()), '3일 전');
});

test('복합 검색은 예약 문자를 인코딩하고 조건 전환 시 커서와 중복 관련 트랙을 제거한다', () => {
  const initial = params('trackId=1&category=PROJECT&relatedTrackId=2&cursor=5&ownerId=7');
  const filtered = feedParams(initial, { query: ' A&B ' });
  assert.equal(feedPath(filtered), posts + '?trackId=1&category=PROJECT&relatedTrackId=2&query=A%26B');
  assert.equal(feedParams(filtered, { trackId: '2' }).has('relatedTrackId'), false);
  assert.equal(feedParams(filtered, { cursor: '3' }).get('query'), 'A&B');
  assert.equal(feedParams(filtered, { query: '' }).has('query'), false);
});

test('새 글은 대상 트랙을 포함하고 수정은 대상과 작성자를 제외하며 관련 트랙 해제를 지원한다', () => {
  assert.deepEqual(postBody({ ...draft, authorId: '42' }, false), { ...draft, title: '질문', content: '내용' });
  assert.deepEqual(postBody({ ...draft, relatedTrackId: '' }, true),
    { category: 'ACADEMIC', title: '질문', content: '내용', relatedTrackId: null });
  for (const bad of [{ trackId: '' }, { category: 'bad' }, { relatedTrackId: '1' }, { title: '  ' },
    { content: ' ' }, { title: '가'.repeat(101) }, { content: '가'.repeat(5001) }]) {
    assert.throws(() => postBody({ ...draft, ...bad }, false));
  }
  const accepted = postBody({ ...draft, title: '가'.repeat(100), content: '𠮷'.repeat(5000) }, true);
  assert.equal(lengthOf(accepted.content), 5000);
});

test('댓글 본문과 서버의 본인 권한을 검증한다', () => {
  assert.deepEqual(commentBody('  댓글\n내용  '), { content: '댓글\n내용' });
  assert.throws(() => commentBody('  '));
  assert.throws(() => commentBody('가'.repeat(1001)));
  assert.equal(commentBody('가'.repeat(1000)).content.length, 1000);
  assert.equal(mayEdit({ isMine: false, canEdit: true }), false);
  assert.equal(mayDelete({ isMine: true }), false);
  assert.equal(mayEdit({ isMine: true, canEdit: true }), true);
  assert.equal(mayDelete({ isMine: true, canDelete: true }), true);
});

test('신고는 사유가 필요하고 기타일 때만 자세한 내용이 필수', () => {
  assert.deepEqual(reportBody({ postId: '3' }, 'SPAM', '  '), { postId: '3', reason: 'SPAM' });
  assert.deepEqual(reportBody({ commentId: '4' }, 'OTHER', ' 이유 '), { commentId: '4', reason: 'OTHER', detail: '이유' });
  assert.throws(() => reportBody({ postId: '3' }, '', ''), /사유/);
  assert.throws(() => reportBody({ postId: '3' }, 'OTHER', ' '), /자세한 내용/);
  assert.throws(() => reportBody({ postId: '3' }, 'SPAM', '가'.repeat(301)), /300자/);
});

test('빈 목록과 잘못된 응답, 네트워크 오류, 권한 오류를 구분한다', async t => {
  const empty = { items: [], nextCursor: null, trackId: null };
  let response = Response.json(empty);
  t.mock.method(globalThis, 'fetch', async () => {
    if (!response) throw new Error();
    return response;
  });
  assert.deepEqual(await readCommunity(posts, {}), empty);
  response = Response.json({ items: [{}] });
  await assert.rejects(readCommunity(posts, {}), /불러오지 못했어요/);
  response = null;
  await assert.rejects(readCommunity(posts, {}), { code: 'NETWORK_ERROR' });
  response = Response.json({ error: { message: '거부', code: 'FORBIDDEN' } }, { status: 403 });
  await assert.rejects(writeCommunity(posts + '/1', 'DELETE', undefined, {}), { status: 403 });
});

test('늦은 응답과 이전 세션의 만료 응답은 새 피드에 영향을 주지 않는다', async t => {
  const slow = Promise.withResolvers();
  const controller = new AbortController();
  const seen = [];
  const next = { items: [], trackId: '2', nextCursor: null };
  let expired = 0;
  const auth = { token: 'test', onUnauthenticated: () => expired++ };
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('=1')) return slow.promise;
    if (url.endsWith('=3')) return Response.json({}, { status: 401 });
    return Response.json(next);
  });
  const old = loadLatest(posts + '?trackId=1', auth, controller.signal, r => seen.push(r));
  controller.abort();
  await loadLatest(posts + '?trackId=2', auth, new AbortController().signal, r => seen.push(r));
  slow.resolve(Response.json({ ...next, trackId: '1' }));
  await old;
  await loadLatest(posts + '?trackId=3', auth, controller.signal, r => seen.push(r));
  assert.equal(expired, 0);
  await loadLatest(posts + '?trackId=3', auth, new AbortController().signal, r => seen.push(r));
  assert.equal(expired, 1);
  assert.deepEqual(seen, [{ data: next }]);
});

test('소명은 1~500자만 보냄', () => {
  assert.deepEqual(appealBody(' 책 나눔 글이에요 '), { content: '책 나눔 글이에요' });
  assert.throws(() => appealBody(' '), /500자/);
  assert.throws(() => appealBody('가'.repeat(501)), /500자/);
});

test('커뮤니티 안내는 이용 정지, 숨겨진 글, 소명 결과 순으로 제목을 정하고 알릴 내용이 없으면 없음', () => {
  const hide = (state, targetType = 'POST', appealUntil = null) => ({ state, targetType, appealUntil });
  const none = { restrictedUntil: null, warning: null, hides: [] };
  assert.equal(noticeText(none), null);
  assert.deepEqual([none, { ...none, hides: [hide('RESTORED')] }, { ...none, hides: [hide('PENDING')] }, { ...none, restrictedUntil: '2027-01-03T06:04:00Z' }]
    .map(canUseCommunity), [true, true, false, false]);
  assert.match(noticeText({ ...none, restrictedUntil: '2027-01-03T06:04:00Z', hides: [hide('REJECTED')] }).title, /까지 이용이 정지됐어요$/);
  assert.deepEqual(noticeText({ ...none, hides: [hide('PENDING'), hide('EXPIRED', 'COMMENT'), hide('RESTORED')] }),
    { title: '내 게시글과 댓글이 숨겨졌어요', detail: '관리자가 소명을 확인하고 있어요.' });
  assert.deepEqual(noticeText({ ...none, warning: { nextRestrictDays: 3 }, hides: [hide('REJECTED')] }),
    { title: '내 게시글이 숨겨졌어요', detail: '한 번 더 숨겨지면 3일 동안 글과 댓글을 쓸 수 없어요.' });
  assert.equal(noticeText({ ...none, hides: [hide('EXPIRED')] }).detail, '소명할 수 있는 기간이 지났어요.');
  assert.equal(noticeText({ ...none, hides: [hide('RESTORED')] }).title, '소명 결과가 나왔어요');
});

test('소명할 수 있는 글이 여러 개면 가장 가까운 기한을 안내', () => {
  const open = appealUntil => ({ state: 'OPEN', targetType: 'POST', appealUntil });
  const { detail } = noticeText({ restrictedUntil: '2027-01-03T06:04:00Z', warning: null,
    hides: [open('2027-01-09T06:04:00Z'), open('2027-01-07T06:04:00Z')] });
  assert.match(detail, /^글과 댓글을 쓰거나 고칠 수 없어요\. 1월 7일 .+까지 소명할 수 있어요\.$/);
});

test('숨겨진 글은 숨긴 방식과 소명 기한을 함께 표시', () => {
  const open = { state: 'OPEN', isAuto: true, appealUntil: '2027-01-07T06:04:00Z' };
  assert.match(hideText(open), /^신고가 모여 자동으로 숨겨졌어요\. 1월 7일 .+까지 소명할 수 있어요\.$/);
  assert.match(hideText({ ...open, isAuto: false }), /^관리자가 숨겼어요\./);
  assert.equal(hideText({ state: 'PENDING' }), '관리자가 소명을 확인하고 있어요.');
});
