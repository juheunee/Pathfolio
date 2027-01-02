import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('화면 오류 안내', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: ErrorBoundary } = await server.ssrLoadModule('/src/components/ErrorBoundary.jsx');
  const failed = props => {
    const boundary = new ErrorBoundary(props);
    boundary.state = ErrorBoundary.getDerivedStateFromError(new Error('비밀 내용'));
    boundary.setState = next => { boundary.state = next; };
    return boundary;
  };

  await t.test('오류가 없으면 원래 화면 표시', () => {
    assert.equal(renderToStaticMarkup(h(ErrorBoundary, { path: '/' }, '홈')), '홈');
  });

  await t.test('오류가 나면 안내와 다시 시도 버튼을 표시하고 오류 내용은 숨김', () => {
    const html = renderToStaticMarkup(failed({ path: '/' }).render());
    assert.match(html, /화면을 보여주지 못했어요/);
    assert.match(html, /다시 시도<\/button>/);
    assert.doesNotMatch(html, /비밀 내용/);
  });

  await t.test('다른 주소로 옮기면 정상 화면으로 복귀, 같은 주소면 안내 유지', () => {
    const boundary = failed({ path: '/courses', children: '교과목' });
    boundary.componentDidUpdate({ path: '/courses' });
    assert.equal(boundary.state.failed, true);
    boundary.componentDidUpdate({ path: '/' });
    assert.equal(boundary.render(), '교과목');
  });
});
