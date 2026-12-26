import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMyRoadmaps, isRoadmapId } from '../api.js';
import { authorTypes, publicError, recommendLabel, sharedRoadmap, unavailable, visibilityLabels } from '../publicRoadmaps.js';
import ImportDialog from '../components/ImportDialog.jsx';
import PageTitle from '../components/PageTitle.jsx';
import CareerTimeline from '../components/CareerTimeline.jsx';
import RoadmapBoard from '../components/RoadmapBoard.jsx';


export function MapInfo({ map, detail = false, compact = false }) {
  const { author, visibility } = map;
  const date = new Date(map.updatedAt ?? NaN);
  return <>
    <div className="actions public-author">
      {!(compact && map.isRecommended && author.type === 'ADMIN') &&
        <span className="badge">{authorTypes[author.type] ?? '작성자'}</span>}
      {map.isRecommended && <span className="badge amber">{recommendLabel(map)}</span>}
      {!compact && author.displayName && <span className="public-name">{author.displayName}</span>}
      {detail && author.email && <a href={'mailto:' + author.email}>{author.email}</a>}
      {!compact && <span>{visibilityLabels[visibility]}</span>}
    </div>
    {!detail && <h3>{map.title}</h3>}
    {(!compact || map.job?.name) && <p className="public-job">{map.job?.name || '희망 직무 미설정'}</p>}
    <div className="public-tracks">
      <span>1트랙 <b>{map.primaryTrack?.name || '정보 없음'}</b></span>
      {(!compact || map.secondaryTrack) && <span>2트랙 <b>{map.secondaryTrack?.name || '정보 없음'}</b></span>}
    </div>
    {(detail || compact) && map.isRecommended && map.recommendationNote && <p className="callout">추천 이유 · {map.recommendationNote}</p>}
    {!compact && <div className="split public-meta">
      <span>가져오기 {map.importCount}회</span>
      {Number.isFinite(date.getTime()) && <time dateTime={map.updatedAt}>{date.toLocaleDateString('ko-KR')} 수정</time>}
    </div>}
  </>;
}

// canImport 가 false 면 가져오기 없이 내용만 표시(관리자의 추천 전 확인)
export default function SharedRoadmap({ id, auth: { token, onUnauthenticated }, back, backState, backLabel = '공개 로드맵 목록', canImport = true }) {
  const [map, setMap] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState(null);
  const [maps, setMaps] = useState(null);
  const [listError, setListError] = useState(false);
  const [listRetry, setListRetry] = useState(0);
  useEffect(() => {
    if (!canImport) return;
    let active = true;
    getMyRoadmaps(token, onUnauthenticated).then(data => {
      if (!Array.isArray(data?.items)) throw new Error();
      if (active) setMaps(data.items);
    }).catch(() => { if (active) setListError(true); });
    return () => { active = false; };
  }, [token, onUnauthenticated, listRetry, canImport]);

  async function refresh() {
    const [source, mine] = await Promise.allSettled([
      sharedRoadmap(id, { token, onUnauthenticated }),
      getMyRoadmaps(token, onUnauthenticated),
    ]);
    if (mine.status === 'fulfilled' && Array.isArray(mine.value.items)) setMaps(mine.value.items);
    if (source.status === 'rejected') throw source.reason;
    setMap(source.value);
    if (mine.status === 'rejected' || !Array.isArray(mine.value.items)) throw new Error();
  }

  function closeImport(recheck) {
    setSelection(null);
    if (recheck) {
      setMap(null);
      setAttempt(n => n + 1);
    }
  }

  useEffect(() => {
    if (!isRoadmapId(id)) { setError(unavailable); return; }
    const controller = new AbortController();
    const { signal } = controller;
    sharedRoadmap(id, { token, onUnauthenticated, signal }).then(data => {
      if (!signal.aborted) setMap(data);
    }).catch(err => {
      if (!signal.aborted && err.status !== 401) setError(publicError(err));
    });
    return () => controller.abort();
  }, [id, token, onUnauthenticated, attempt]);

  return <div className="public-explore">
    <Link to={back} state={backState}>← {backLabel}</Link>
    <PageTitle title={map?.title || '공개 로드맵 상세'}><span className="badge">읽기 전용</span></PageTitle>
    {error ? <section className="panel" role="alert"><p>{error}</p>
      {error !== unavailable && <button className="button secondary" onClick={() => {
        setError(''); setAttempt(n => n + 1);
      }}>다시 시도</button>}
    </section> : !map ? <p role="status">계획을 불러오는 중입니다.</p> : <>
      <section className="panel shared-summary"><MapInfo map={map} detail /></section>
      {listError && <p role="alert">내 로드맵 목록을 불러오지 못했습니다. <button className="button secondary"
        onClick={() => { setListError(false); setListRetry(n => n + 1); }}>다시 조회</button></p>}
      {maps && !maps.some(m => m.id === id) && <div className="actions">
        <button className="button" onClick={() => setSelection({})}>내 로드맵으로 가져오기</button>
      </div>}
      <RoadmapBoard terms={map.terms} {...(canImport ? { onInspect: setSelection } : { token, onUnauthenticated })} />
      {selection && <ImportDialog {...{ map, maps, selection, refresh }} auth={{ token, onUnauthenticated }} onClose={closeImport} />}
      <CareerTimeline goals={map.milestones} />
    </>}
  </div>;
}
