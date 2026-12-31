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

// 작성자와 작성 시각. 글 상세처럼 둘을 다른 자리에 놓는 화면은 showAuthor, showDate로 하나만 표시
export function Byline({ item, showAuthor = true, showDate = true }) {
  return <span className="cm-byline">
    {showAuthor && <>
      <span className="cm-author">{item.author.displayName}</span>
      {item.author.affiliation && <span className="badge">{item.author.affiliation}</span>}
    </>}
    {showDate && <>
      <time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time>
      {item.updatedAt !== item.createdAt && <span>수정됨</span>}
    </>}
  </span>;
}

export function Tags({ post, showTrack }) {
  // 관련 트랙 이름만 나오면 게시판 이름으로 보일 수 있어 항상 게시판과 함께 표시
  const names = [post.track.name, post.relatedTrack?.name].filter(Boolean);
  return <div className="cm-tags">
    <span className="badge">{categories[post.category]}</span>
    {(showTrack || post.relatedTrack) && <span>{names.join(' | ')}</span>}
  </div>;
}

export function TrackOptions({ tracks, exclude }) {
  return tracks.filter(t => t.id !== exclude).map(t => <option key={t.id} value={t.id}>{t.name}</option>);
}
