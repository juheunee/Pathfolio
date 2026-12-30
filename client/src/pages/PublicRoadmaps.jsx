import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { roadmapReturn } from '../communityApi.js';
import { getJobs, getTracks } from '../api.js';
import { publicRange, watchPublicList } from '../publicListRefresh.js';
import { authorTypes, publicError, publicFilters } from '../publicRoadmaps.js';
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
  const position = React.useMemo(() => ({ current: null }), [token]);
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

  return <div className="public-explore public-browse">
    <PageTitle title="공개 로드맵" />
    <Filters {...{ filters, change, auth }} />
    <Results key={token + ':' + query} {...{ query, auth, position }} change={change} />
  </div>;
}

// 트랙과 희망 직무 선택지 조회(공개 목록 조건, 관리자의 새 로드맵 작성 공용)
export function useOptions({ token, onUnauthenticated }) {
  const [{ tracks, jobs }, setOptions] = useState({ tracks: [], jobs: [] });
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const expired = () => { if (active) onUnauthenticated?.(); };
    Promise.all([getTracks(token, expired), getJobs(token, expired)]).then(([trackList, jobList]) => {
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
  const [page, setPage] = useState({ items: [], count: 0 });
  const [loading, setLoading] = useState('로드맵을 불러오는 중입니다.');
  const [error, setError] = useState('');
  const load = useRef(null);
  const filters = new URLSearchParams(query);

  useEffect(() => {
    let count = 0;
    return watchPublicList(window, () => {
      // 여러 이벤트가 이어져도 카드가 사라지기 전의 위치를 한 번만 저장한다.
      // 4쪽 이상이면 복귀 시 연쇄 요청을 줄이기 위해 첫 페이지부터 다시 시작한다.
      if (count && count <= 3 && position.current?.query !== query) {
        position.current = { query, pages: count, y: window.scrollY };
      }
      load.current = null;
      setPage({ items: [], count: 0 });
      setError('');
      setLoading('공개 상태를 다시 확인하고 있습니다.');
    }, signal => {
      async function read(previous) {
        const saved = position.current;
        const pages = previous ? previous.count + 1 : saved?.query === query ? saved.pages : 1;
        load.current = null;
        setError('');
        if (previous) setLoading('로드맵을 더 불러오는 중입니다.');
        else setLoading(message => message || '공개 상태를 다시 확인하고 있습니다.');
        try {
          const result = await publicRange(query, { token, onUnauthenticated, signal }, pages, previous);
          if (signal.aborted) return;
          count = result.count;
          setPage(result);
        } catch (err) {
          if (signal.aborted || err.status === 401) return;
          setError(err.code === 'NETWORK_ERROR' ? err.message : err.status >= 500
            ? '서버에서 로드맵을 불러오지 못했습니다.' : publicError(err));
        }
        load.current = read;
        setLoading('');
      }
      read();
    });
  }, [query, token, onUnauthenticated, position]);

  useEffect(() => {
    const saved = position.current;
    if (loading || error || saved?.query !== query) return;
    position.current = null;
    if (saved.id) document.getElementById('public-map-' + saved.id)?.focus({ preventScroll: true });
    window.scrollTo(0, saved.y);
  }, [loading, error, position, query]);

  return <>
    <div className="split public-sort">
      <div>
        <h2>탐색 결과 <small aria-live="polite">{page.count > 0 && (page.next ? '불러온 ' : '') + page.items.length + '개'}</small></h2>
        <small>{filters.get('sort') === 'IMPORTS' ? '전체와 카드 가져오기를 합산합니다.'
          : !filters.has('sort') && '관리자 추천을 먼저 표시합니다.'}</small>
      </div>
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
          {map.isRecommended && map.recommendationNote && <p className="callout">{map.recommendationNote}</p>}
        </Link>
      </li>)}
    </ul>
    <div className="public-footer">
      {loading ? <p role="status">{loading}</p>
        : error ? <div role="alert">{error} <button className="button secondary"
          onClick={() => load.current?.(page.count ? page : null)}>다시 시도</button></div>
        : !page.items.length ? <section className="panel">
          <h2>{['jobId', 'primaryTrackId', 'secondaryTrackId', 'authorType', 'recommended'].some(key => filters.has(key))
            ? '조건에 맞는 로드맵이 없습니다.' : '아직 공개된 로드맵이 없습니다.'}</h2>
          <button className="button secondary" onClick={() => change()}>전체 조건으로 보기</button>
        </section>
        : page.next && <button className="button secondary" onClick={() => load.current?.(page)}>더 보기</button>}
    </div>
  </>;
}
