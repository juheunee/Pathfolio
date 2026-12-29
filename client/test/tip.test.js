import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('설명 풍선', async t => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: Tip } = await server.ssrLoadModule('/src/components/Tip.jsx');
  const described = html => html.match(/aria-describedby="([^"]+)"/)[1] === html.match(/ id="([^"]+)" role="tooltip"/)[1];

  await t.test('버튼에 붙이면 버튼을 하나만 두고 설명을 연결', () => {
    const html = renderToStaticMarkup(h(Tip, { text: '설명' }, h('button', { type: 'button' }, '숨기기')));
    assert.equal(html.match(/<button/g).length, 1);
    assert.ok(described(html));
  });

  await t.test('글자에 붙이면 키보드로도 설명을 볼 수 있는 버튼으로 표시', () => {
    const html = renderToStaticMarkup(h(Tip, { text: '설명' }, '가져오기'));
    assert.match(html, /<button type="button" class="tip-term"[^>]*>가져오기<\/button>/);
    assert.ok(described(html));
  });
});
