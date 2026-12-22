import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { apiRequest, getTracks } from '../api.js';
import { authorTypes, listQuery, mergePublic, publicError, publicFilters } from '../publicRoadmaps.js';
import PageTitle from '../components/PageTitle.jsx';
import SharedRoadmap, { MapInfo } from './SharedRoadmap.jsx';
import './publicRoadmaps.css';

const base = '/public/roadmaps';

export default function PublicRoadmaps({ token, onUnauthenticated }) {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const filters = publicFilters(params);
  const query = filters.toString();
  const position = useRef(null);
  const [jobs, setJobs] = useState([]);
  const auth = { token, onUnauthenticated };

  if (id) return <SharedRoadmap key={id} id={id} auth={auth} back={base + (query ? '?' + query : '')} />;

  function change(name, value) {
    position.current = null;
    if (!name) { setParams({}); return; }
    const next = new URLSearchParams(filters);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(publicFilters(next));
  }

  return <div className="public-explore">
    <PageTitle title="공개 로드맵" />
    <p>희망 직무와 트랙 조합으로 다른 사람의 학기별 계획과 졸업 후 진로를 살펴보세요.</p>
    <Filters {...{ filters, jobs, change, auth }} />
    <Results key={query} {...{ query, auth, position, setJobs }} change={change} />
  </div>;
}

function Filters({ filters, jobs, change, auth: { token, onUnauthenticated } }) {
  const [tracks, setTracks] = useState([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    getTracks(token, onUnauthenticated).then(result => {
      if (!Array.isArray(result?.items)) throw new Error();
      if (active) setTracks(result.items);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [token, onUnauthenticated, retry]);

  function field(key, label, choices) {
    const selected = filters.get(key) || '';
    return <label className="field">{label}
      <select value={selected} onChange={e => change(key, e.target.value)}>
        <option value="">전체</option>
        {selected && !choices.some(item => item.id === selected) && <option value={selected}>{label} ID {selected}</option>}
        {choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>;
  }

  return <section className="panel" aria-label="탐색 조건">
    <div className="public-filters">
      {field('primaryTrackId', '제1트랙', tracks)}
      {field('secondaryTrackId', '제2트랙', tracks)}
      {field('jobId', '희망 직무', jobs)}
      {field('authorType', '작성자', Object.entries(authorTypes).map(([id, name]) => ({ id, name })))}
      <button className="button secondary" onClick={() => change()}>조건 초기화</button>
    </div>
    <small>희망 직무는 지금까지 불러온 공개 로드맵에서 선택할 수 있어요.</small>
    {failed && <p role="alert">트랙 목록을 불러오지 못했습니다. <button className="button secondary"
      onClick={() => { setFailed(false); setRetry(n => n + 1); }}>트랙 다시 시도</button></p>}
  </section>;
}

function Results({ query, auth: { token, onUnauthenticated }, position, setJobs, change }) {
  const [page, setPage] = useState({ items: [], count: 0 });
  const [request, setRequest] = useState({ cursor: null });
  const [error, setError] = useState('');
  const filters = new URLSearchParams(query);

  useEffect(() => {
    if (!request) return;
    const { cursor } = request;
    const controller = new AbortController();
    const { signal } = controller;
    const path = '/public/roadmaps?' + listQuery(new URLSearchParams(query), cursor);
    apiRequest(path, { token, onUnauthenticated, signal }).then(data => {
      if (signal.aborted) return;
      if (!Array.isArray(data?.items)) throw new Error();
      const incoming = mergePublic([], data.items);
      setJobs(previous => {
        const options = new Map(previous.map(job => [job.id, job]));
        for (const { job } of incoming) if (job?.id && job.name) options.set(job.id, job);
        return [...options.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      });
      const next = data.nextCursor && data.nextCursor !== cursor ? data.nextCursor : null;
      setPage(prev => ({ items: mergePublic(prev.items, incoming), next, count: prev.count + 1 }));
      setRequest(null);
    }).catch(err => {
      if (signal.aborted || err.status === 401) return;
      setError(publicError(err));
      setRequest(null);
    });
    return () => controller.abort();
  }, [request, token, onUnauthenticated, query, setJobs]);

  // 상세에서 돌아오면 공개 권한을 다시 확인하며 이전 위치까지 서버 커서를 따라간다.
  useEffect(() => {
    const saved = position.current;
    if (request || error || saved?.query !== query) return;
    if (page.count < saved.pages && page.next) {
      setRequest({ cursor: page.next });
      return;
    }
    position.current = null;
    document.getElementById('public-map-' + saved.id)?.focus({ preventScroll: true });
    window.scrollTo(0, saved.y);
  }, [page, request, error, position, query]);

  return <>
    <div className="split public-sort">
      <div><h2>로드맵 둘러보기</h2><small>가져오기 수는 로드맵 전체와 카드 한 장을 가져온 횟수의 합계예요.</small></div>
      <select aria-label="정렬" value={filters.get('sort') || 'RECENT'} onChange={e => change('sort', e.target.value)}>
        <option value="RECENT">최신순</option>
        <option value="IMPORTS">가져오기 많은 순</option>
      </select>
    </div>
    <ul className="public-grid">
      {page.items.map(map => <li key={map.id}>
        <Link className="panel public-card" id={'public-map-' + map.id} to={base + '/' + map.id + (query ? '?' + query : '')}
          onClick={() => { position.current = { query, pages: page.count, id: map.id, y: window.scrollY }; }}>
          <MapInfo map={map} />
        </Link>
      </li>)}
    </ul>
    <div className="public-footer">
      {request ? <p role="status">로드맵을 불러오는 중입니다.</p>
        : error ? <div role="alert">{error} <button className="button secondary"
          onClick={() => { setError(''); setRequest({ cursor: page.next }); }}>다시 시도</button></div>
        : !page.items.length ? <section className="panel">
          <h2>{['jobId', 'primaryTrackId', 'secondaryTrackId', 'authorType'].some(key => filters.has(key))
            ? '조건에 맞는 로드맵이 없습니다.' : '아직 공개된 로드맵이 없습니다.'}</h2>
          <button className="button secondary" onClick={() => change()}>전체 조건으로 보기</button>
        </section>
        : page.next && <button className="button secondary" onClick={() => setRequest({ cursor: page.next })}>더 보기</button>}
    </div>
  </>;
}
