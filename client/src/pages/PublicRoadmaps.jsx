import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { roadmapReturn } from '../communityApi.js';
import { getJobs, getTracks } from '../api.js';
import { authorTypes, mergePublic, publicError, publicFilters, publicPage } from '../publicRoadmaps.js';
import PageTitle from '../components/PageTitle.jsx';
import SharedRoadmap, { MapInfo } from './SharedRoadmap.jsx';
import './publicRoadmaps.css';

const base = '/public/roadmaps';

export default function PublicRoadmaps({ token, onUnauthenticated }) {
  const { id } = useParams();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  const filters = publicFilters(params);
  const query = filters.toString();
  const position = useRef(null);
  const auth = { token, onUnauthenticated };

  if (id) return <SharedRoadmap key={id} id={id} auth={auth} {...roadmapReturn(state?.community, query)} />;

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
    <Filters {...{ filters, change, auth }} />
    <Results key={query} {...{ query, auth, position }} change={change} />
  </div>;
}

// 트랙과 희망 직무 선택지 조회(공개 목록 조건, 관리자의 새 로드맵 작성 공용)
export function useOptions({ token, onUnauthenticated }) {
  const [{ tracks, jobs }, setOptions] = useState({ tracks: [], jobs: [] });
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all([getTracks(token, onUnauthenticated), getJobs(token, onUnauthenticated)]).then(([trackList, jobList]) => {
      if (!Array.isArray(trackList?.items) || !Array.isArray(jobList?.items)) throw new Error();
      if (active) setOptions({ tracks: trackList.items, jobs: jobList.items });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [token, onUnauthenticated, retry]);
  return { tracks, jobs, notice: failed && <p role="alert">트랙과 희망 직무 목록을 불러오지 못했습니다. <button type="button" className="button secondary"
    onClick={() => { setFailed(false); setRetry(n => n + 1); }}>목록 다시 시도</button></p> };
}

export function Filters({ filters, change, auth }) {
  const { tracks, jobs, notice } = useOptions(auth);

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
      {field('recommended', '추천 여부', [{ id: 'true', name: '추천만' }])}
      <button className="button secondary" onClick={() => change()}>조건 초기화</button>
    </div>
    {notice}
  </section>;
}

function Results({ query, auth: { token, onUnauthenticated }, position, change }) {
  const [page, setPage] = useState({ items: [], count: 0, next: { cursor: null } });
  const [request, setRequest] = useState(page.next);
  const [error, setError] = useState('');
  const filters = new URLSearchParams(query);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    publicPage(new URLSearchParams(query), request, { token, onUnauthenticated, signal }).then(result => {
      if (signal.aborted) return;
      setPage(prev => ({ ...result, items: mergePublic(prev.items, result.items), count: prev.count + 1 }));
      setRequest(null);
    }).catch(err => {
      if (signal.aborted || err.status === 401) return;
      setError(publicError(err));
      setRequest(null);
    });
    return () => controller.abort();
  }, [request, token, onUnauthenticated, query]);

  // 상세에서 돌아오면 공개 권한을 다시 확인하며 이전 위치까지 서버 커서를 따라간다.
  useEffect(() => {
    const saved = position.current;
    if (request || error || saved?.query !== query) return;
    if (page.count < saved.pages && page.next) {
      setRequest(page.next);
      return;
    }
    position.current = null;
    document.getElementById('public-map-' + saved.id)?.focus({ preventScroll: true });
    window.scrollTo(0, saved.y);
  }, [page, request, error, position, query]);

  return <>
    <div className="split public-sort">
      <div><h2>로드맵 둘러보기</h2><small>추천순은 관리자가 추천한 로드맵부터 보여드려요. 가져오기 수는 로드맵 전체와 카드 한 장을 가져온 횟수의 합계예요.</small></div>
      <select aria-label="정렬" value={filters.get('sort') || 'RECOMMENDED'} onChange={e => change('sort', e.target.value)}>
        <option value="RECOMMENDED">추천순</option>
        <option value="RECENT">최신순</option>
        <option value="IMPORTS">가져오기 많은 순</option>
      </select>
    </div>
    {page.sameFirstTrack && page.items.length > 0 && <p className="callout" role="status">
      조건에 맞는 같은 조합의 로드맵이 없어요. 대신 <b>1트랙이 같은 로드맵</b>을 보여드려요. 2트랙은 선택한 트랙과 달라요.
    </p>}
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
          onClick={() => { setError(''); setRequest(page.next); }}>다시 시도</button></div>
        : !page.items.length ? <section className="panel">
          <h2>{['jobId', 'primaryTrackId', 'secondaryTrackId', 'authorType', 'recommended'].some(key => filters.has(key))
            ? '조건에 맞는 로드맵이 없습니다.' : '아직 공개된 로드맵이 없습니다.'}</h2>
          <button className="button secondary" onClick={() => change()}>전체 조건으로 보기</button>
        </section>
        : page.next && <button className="button secondary" onClick={() => setRequest(page.next)}>더 보기</button>}
    </div>
  </>;
}
