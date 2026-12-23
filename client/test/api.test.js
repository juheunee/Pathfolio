import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest, deleteRoadmap, getMe, getRoadmap, login, renameRoadmap, setRepresentative } from '../src/api.js';

const originalFetch = globalThis.fetch;

test('roadmap detail uses the requested owner route and rejects unrelated responses', async () => {
  const data = { id: '12', title: '계획', primaryTrack: { name: 'A' }, secondaryTrack: { name: 'B' },
    terms: [{ items: [] }], milestones: [] };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/v1/roadmaps/12');
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.headers.Authorization, 'Bearer t');
    return Response.json(data);
  };
  assert.deepEqual(await getRoadmap('t', '12'), data);
  data.terms = null;
  await assert.rejects(getRoadmap('t', '12'), { code: 'INVALID_RESPONSE' });
  data.terms = [];
  data.id = '13';
  await assert.rejects(getRoadmap('t', '12'), { code: 'INVALID_RESPONSE' });
});

test('roadmap detail rejects invalid ids before fetching and expires only on 401', async () => {
  let requests = 0;
  let expired = 0;
  let status = 404;
  globalThis.fetch = async () => {
    requests++;
    return Response.json({ error: { message: '조회 실패' } }, { status });
  };
  const load = id => getRoadmap('t', id, () => { expired++; });
  for (const id of ['0', '01', '../me', '12345678901']) await assert.rejects(load(id), { status: 400 });
  assert.equal(requests, 0);
  await assert.rejects(load('1'), { status: 404 });
  assert.equal(expired, 0);
  status = 401;
  await assert.rejects(load('1'), { status: 401 });
  assert.equal(expired, 1);
});
afterEach(() => { globalThis.fetch = originalFetch; });

test('login sends credentials only in the JSON request and reads the current API shape', async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/v1/auth/login');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { loginId: 'demo', password: 'test' });
    return Response.json({ accessToken: 'token', account: { id: '1' } });
  };
  assert.equal((await login('demo', 'test')).accessToken, 'token');
});

test('authenticated requests use Bearer token and notify only on 401', async () => {
  let expired = 0;
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer token');
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: '만료' } }, { status: 401 });
  };
  await assert.rejects(getMe('token', () => { expired += 1; }), error =>
    error.status === 401 && error.code === 'UNAUTHENTICATED');
  assert.equal(expired, 1);
});

test('network failure and an unavailable collection stay distinct from an empty list', async () => {
  globalThis.fetch = async () => { throw new TypeError('network'); };
  await assert.rejects(apiRequest('/me'), error => error.code === 'NETWORK_ERROR');
  globalThis.fetch = async () =>
    Response.json({ error: { code: 'NOT_FOUND', message: '주소 없음' } }, { status: 404 });
  await assert.rejects(apiRequest('/me/roadmaps'), error => error.status === 404);
});

test('track explore helpers call the catalog API paths with the token', async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options.method ?? 'GET', options.headers.Authorization, options.body ?? null]);
    return Response.json({ items: [] });
  };
  const { getDepartments, getTracks, getTrackCourses, getTrackComparison, createRoadmap } = await import('../src/api.js');
  await getDepartments('t');
  await getTracks('t');
  await getTrackCourses('t', '3');
  await getTrackComparison('t', '1', '2');
  await createRoadmap('t', { title: 'x', primaryTrackId: '1', secondaryTrackId: '2' });
  assert.deepEqual(calls, [
    ['/api/v1/departments', 'GET', 'Bearer t', null],
    ['/api/v1/tracks', 'GET', 'Bearer t', null],
    ['/api/v1/tracks/3/courses', 'GET', 'Bearer t', null],
    ['/api/v1/track-comparisons?firstTrackId=1&secondTrackId=2', 'GET', 'Bearer t', null],
    ['/api/v1/roadmaps', 'POST', 'Bearer t', '{"title":"x","primaryTrackId":"1","secondaryTrackId":"2"}'],
  ]);
});

test('이름 변경, 대표 설정, 삭제는 해당 로드맵 주소로 요청하고 본문 없는 204도 성공으로 처리한다', async () => {
  const calls = [];
  globalThis.fetch = async (url, { method, body }) => {
    calls.push([method, url, body && JSON.parse(body)]);
    return method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
  };
  await renameRoadmap({}, '12', '새 이름');
  await setRepresentative({}, '12');
  await deleteRoadmap({}, '12');
  assert.deepEqual(calls, [
    ['PATCH', '/api/v1/roadmaps/12', { title: '새 이름' }],
    ['PUT', '/api/v1/roadmaps/12/representative', undefined],
    ['DELETE', '/api/v1/roadmaps/12', undefined],
  ]);
});
