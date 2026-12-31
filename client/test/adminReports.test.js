import test from 'node:test';
import assert from 'node:assert/strict';
import { decideReport, listReports, reasonText } from '../src/adminReports.js';

const item = { id: '7', status: 'OPEN', content: '내용', reasons: [{ reason: 'SPAM', count: 2 }], earlierVersions: [] };

test('신고 사유는 한국어 이름과 건수로 표시', () => {
  assert.equal(reasonText([{ reason: 'ABUSE', count: 2 }, { reason: 'OTHER', count: 1 }]), '욕설/비방 2건, 기타 1건');
});

test('처리 요청은 화면이 보던 상태와 바꿀 상태를 함께 보냄', async t => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push([url, options.method, JSON.parse(options.body)]);
    return Response.json({ id: '7' });
  });
  await decideReport({}, item, 'HIDDEN');
  await decideReport({}, { ...item, status: 'HIDDEN' }, 'DISMISSED');
  await decideReport({}, { ...item, status: 'APPEALED' }, 'HIDDEN');
  assert.deepEqual(sent, [
    ['/api/v1/admin/reports/7', 'PATCH', { currentStatus: 'OPEN', status: 'HIDDEN' }],
    ['/api/v1/admin/reports/7', 'PATCH', { currentStatus: 'HIDDEN', status: 'DISMISSED' }],
    ['/api/v1/admin/reports/7', 'PATCH', { currentStatus: 'APPEALED', status: 'HIDDEN' }],
  ]);
});

test('다음 목록은 커서로 이어 받고 형식이 다른 응답은 오류', async t => {
  let body = { items: [item], nextCursor: null };
  let last;
  t.mock.method(globalThis, 'fetch', async url => { last = url; return Response.json(body); });
  assert.deepEqual(await listReports({}, 'OPEN', '9'), body);
  assert.equal(last, '/api/v1/admin/reports?status=OPEN&cursor=9');
  body = { items: [{ id: '7' }] };
  await assert.rejects(listReports({}, 'OPEN'), /응답 형식/);
});
