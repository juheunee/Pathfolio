import React, { useEffect, useRef, useState } from 'react';
import { watchPublicList } from '../publicListRefresh.js';
import { categories, loadLatest, writeCommunity } from '../communityApi.js';

export function useRead(path, { token, onUnauthenticated }) {
  const [result, setResult] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) {
      setResult({});
      return;
    }
    const read = signal => loadLatest(path, { token, onUnauthenticated }, signal,
      value => setResult({ value, path, attempt, token }));
    if (path.startsWith('/public/roadmaps?')) {
      return watchPublicList(window, () => setResult({}), read);
    }
    const controller = new AbortController();
    read(controller.signal);
    return () => controller.abort();
  }, [path, token, onUnauthenticated, attempt]);
  return { ...(result.token === token && result.path === path && result.attempt === attempt && result.value), retry: () => setAttempt(n => n + 1) };
}

export function useWrite({ token, onUnauthenticated }) {
  const request = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => () => request.current?.abort(), []);

  async function send(path, method, payload, done, denied) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const data = await writeCommunity(path, method, payload?.(), { token, onUnauthenticated }, controller.signal);
      if (!controller.signal.aborted) done(data);
    } catch (err) {
      if (controller.signal.aborted || err.status === 401) return;
      setError(err);
      // 작성 제한은 볼 권한이 사라진 것이 아니라 입력한 내용을 그대로 두고 안내만 표시
      if ((err.status === 403 && err.code !== 'COMMUNITY_RESTRICTED') || err.status === 404) denied?.(err);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return { busy, error, send, clear: () => setError(null) };
}

export function Feedback({ result, loading }) {
  if (result.data) return null;
  const { error, retry } = result;
  if (!error) return <p role="status" className="cm-message">{loading}</p>;
  return <div role="alert" className="cm-message">
    <p>{error.status === 404 ? '삭제되었거나 볼 수 없는 게시글입니다.'
      : error.status === 403 ? '이 요청을 처리할 권한이 없습니다.' : error.message}</p>
    {![400, 403, 404].includes(error.status) &&
      <button type="button" className="button secondary" onClick={retry}>다시 시도</button>}
  </div>;
}

export const date = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});

export function Byline({ item }) {
  return <span className="cm-byline">
    <span>{item.author.displayName}</span>
    <time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time>
    {item.updatedAt !== item.createdAt && <span>수정됨</span>}
  </span>;
}

export function Tags({ post, showTrack }) {
  return <div className="cm-tags">
    <span className="badge">{categories[post.category]}</span>
    {showTrack && <span>{post.track.name}</span>}
    {post.relatedTrack && <span>관련 · {post.relatedTrack.name}</span>}
  </div>;
}

export function TrackOptions({ tracks, exclude }) {
  return tracks.filter(t => t.id !== exclude).map(t => <option key={t.id} value={t.id}>{t.name}</option>);
}
