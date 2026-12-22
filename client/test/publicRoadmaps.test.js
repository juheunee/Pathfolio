import test from 'node:test';
import assert from 'node:assert/strict';
import { listQuery, mergePublic, publicError, publicFilters, sharedCard, sharedRoadmap, unavailable, visibleAuthor } from '../src/publicRoadmaps.js';

const filters = new URLSearchParams('primaryTrackId=1&secondaryTrackId=2&jobId=3&authorType=ALUMNI&sort=IMPORTS&cursor=bad&query=x');

test('공개 목록은 지원하는 필터와 서버 커서만 전송한다', () => {
  assert.deepEqual(Object.fromEntries(new URLSearchParams(listQuery(filters, '12_34'))), {
    primaryTrackId: '1', secondaryTrackId: '2', jobId: '3', authorType: 'ALUMNI',
    sort: 'IMPORTS', limit: '20', cursor: '12_34',
  });
});

test('정렬 변경과 조건 초기화 시 이전 커서를 재사용하지 않는다', () => {
  const next = publicFilters(filters);
  next.set('sort', 'RECENT');
  assert.equal(new URLSearchParams(listQuery(next)).has('cursor'), false);
  assert.equal(listQuery(new URLSearchParams('sort=invalid&authorType=OTHER&jobId=-1')), 'sort=RECENT&limit=20');
});

test('익명과 친구 공개 응답에 신원 정보가 섞여도 작성자 유형만 남긴다', () => {
  const author = { id: '12', displayName: '비공개 이름', email: 'private@example.com', type: 'STUDENT' };
  for (const visibility of ['ANONYMOUS', 'PRIVATE', 'FRIENDS']) {
    assert.deepEqual(visibleAuthor({ visibility, author }), { type: 'STUDENT', displayName: null, email: null });
  }
  assert.deepEqual(visibleAuthor({ visibility: 'PUBLIC', author: { ...author, email: null } }),
    { type: 'STUDENT', displayName: '비공개 이름', email: null });
});

test('중복 ID를 합치고 비공개와 친구 공개는 목록에서 제외한다', () => {
  const item = { id: '1', visibility: 'PUBLIC' };
  const result = mergePublic([item], [item, { id: '2', visibility: 'FRIENDS' }, { id: '3', visibility: 'PRIVATE' },
    { id: '4', visibility: 'ANONYMOUS' }]);
  assert.deepEqual(result.map(x => x.id), ['1', '4']);
});

test('공유 카드는 원본 ID와 과목 정보를 보존하고 개인 결과와 완료 표시는 제거한다', () => {
  const card = sharedCard({ id: '7', termId: '8', kind: 'COURSE', title: '과목', credits: 3, isCompleted: true,
    resultNote: '개인 기록', completedAt: 'today', isRetake: true, gradeLetter: 'A', accountId: '123' });
  assert.deepEqual([card.id, card.termId, card.title, card.credits], ['7', '8', '과목', 3]);
  for (const field of ['isCompleted', 'resultNote', 'completedAt', 'isRetake', 'gradeLetter', 'accountId']) {
    assert.equal(field in card, false);
  }
});

test('공유 상세는 공유 전용 GET만 사용하고 응답 ID가 다르면 거부한다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '9', terms: [], milestones: [] }));
  await sharedRoadmap('9', {});
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/api/v1/shared/roadmaps/9');
  assert.equal(options.method ?? 'GET', 'GET');
  await assert.rejects(sharedRoadmap('8', {}));
  await assert.rejects(sharedRoadmap('invalid', {}));
  assert.equal(fetch.mock.callCount(), 2);
});

test('권한 없음과 없는 ID의 오류 메시지를 구분하지 않는다', () => {
  assert.equal(publicError({ status: 403 }), unavailable);
  assert.equal(publicError({ status: 404 }), unavailable);
  assert.notEqual(publicError({ status: 500 }), unavailable);
});
