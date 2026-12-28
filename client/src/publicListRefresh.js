import { mergePublic, publicPage } from './publicRoadmaps.js';

// 숨김 즉시 기존 요청과 표시 데이터를 폐기한다. 복귀 시 연이어 오는 두 이벤트는 한 번만 처리한다.
export function watchPublicList(target, reset, load) {
  const { document } = target;
  let controller, timer;
  function start() {
    if (document.hidden) return;
    controller = new AbortController();
    load(controller.signal);
  }
  function cancel() {
    clearTimeout(timer);
    controller?.abort();
  }
  function refresh() {
    cancel();
    reset();
    if (!document.hidden) timer = setTimeout(start, 60);
  }
  target.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  start();
  return () => {
    cancel();
    target.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}

// 복귀 시에는 빈 목록에서 시작하고 더 보기에서만 같은 조회의 이전 결과를 이어 붙인다.
export async function publicRange(query, auth, pages, previous) {
  const filters = new URLSearchParams(query);
  const { signal, onUnauthenticated } = auth;
  const active = { ...auth, onUnauthenticated: () => {
    if (!signal.aborted) onUnauthenticated?.();
  } };
  let page = previous ?? { items: [], count: 0, next: {} };
  while (page.next && page.count < pages) {
    const result = await publicPage(filters, page.next, active);
    signal.throwIfAborted();
    page = { ...result, items: mergePublic(page.items, result.items), count: page.count + 1 };
  }
  return page;
}
