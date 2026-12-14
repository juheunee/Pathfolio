import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest, getMe, login } from '../src/api.js';

const originalFetch = globalThis.fetch;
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
