import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getMyRoadmaps, isRoadmapId } from '../api.js';
import { koreanTime } from '../koreanTime.js';
import { isFriendMapVisibility } from '../friendRoadmaps.js';
import { authorTypes, publicError, recommendLabel, sharedRoadmap, unavailable, watchSharedRoadmap, visibilityLabels } from '../publicRoadmaps.js';
import ImportDialog from '../components/ImportDialog.jsx';
import PageTitle from '../components/PageTitle.jsx';
import RecommendButton from '../components/RecommendButton.jsx';
import CareerTimeline from '../components/CareerTimeline.jsx';
import RoadmapBoard from '../components/RoadmapBoard.jsx';

const updatedTime = koreanTime({ hour: '2-digit', minute: '2-digit' });


export function MapInfo({ map, detail = false, compact = false, showTime = false }) {
  const { author, visibility } = map;
  const date = new Date(map.updatedAt ?? NaN);
  return <>
    <div className="actions public-author">
      {author && !(compact && map.isRecommended && author.type === 'ADMIN') &&
        <span className="badge">{authorTypes[author.type] ?? '작성자'}</span>}
      {map.isRecommended && <span className="badge amber">{recommendLabel(map)}</span>}
      {!compact && author?.displayName && <span className="public-name">{author.displayName}</span>}
      {detail && author?.email && <a href={'mailto:' + author.email}>{author.email}</a>}
      {!compact && <span>{visibilityLabels[visibility]}</span>}
    </div>
    {!detail && <h3>{map.title}</h3>}
    {(!compact || map.job?.name) && <p className="public-job">{map.job?.name || '희망 직무 미설정'}</p>}
    {compact ? <p className="public-tracks">{[map.primaryTrack, map.secondaryTrack].map(t => t?.name).filter(Boolean).join(', ')}</p>
      : <div className="public-tracks">
        <span>1트랙 <b>{map.primaryTrack?.name || '정보 없음'}</b></span>
        <span>2트랙 <b>{map.secondaryTrack?.name || '정보 없음'}</b></span>
      </div>}
    {(detail || compact) && map.isRecommended && map.recommendationNote && <p className="callout">{map.recommendationNote}</p>}
    {!compact && <div className="split public-meta">
      {map.importCount != null && <span>가져오기 {map.importCount}회</span>}
      {Number.isFinite(date.getTime()) && <time dateTime={map.updatedAt}>{date.toLocaleDateString('ko-KR')}
        {showTime && ' ' + updatedTime(date)} 수정</time>}
    </div>}
  </>;
}

// canImport 가 false 면 가져오기 없이 내용만 표시(관리자의 추천 전 확인). admin 이면 제목 옆에 추천 버튼 표시
export default function SharedRoadmap({ id, auth: { token, onUnauthenticated }, back, backState, backLabel = '공개 로드맵 목록', canImport = true, admin, friendsOnly = false }) {
  const [map, setMap] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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

  const revision = useRef(0);
  async function refresh() {
    const started = revision.current;
    const [source, mine] = await Promise.allSettled([
      sharedRoadmap(id, { token, onUnauthenticated }),
      getMyRoadmaps(token, onUnauthenticated),
    ]);
    if (started !== revision.current) return;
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
    return watchSharedRoadmap(id, { token, onUnauthenticated }, window, {
      reset() {
        // 권한 재확인 전에 시작한 가져오기 후속 조회도 이전 내용을 복원할 수 없다.
        revision.current += 1;
        setSelection(null);
        // 관리자가 쓰던 추천 이유가 사라지지 않도록 다시 확인하는 동안 화면 유지
        if (!admin) setMap(null);
        setError('');
      },
      show: setMap,
      fail: err => { setMap(null); setError(publicError(err)); },
    });
  }, [id, token, onUnauthenticated, attempt, admin]);

  // 친구 목록에서 익명으로 바뀐 원본을 작성자와 연결하지 않는다.
  if (friendsOnly && map && !isFriendMapVisibility(map.visibility)) {
    return <div className="public-explore">
      <Link to={back} state={backState}>← {backLabel}</Link>
      <p role="alert">{unavailable}</p>
    </div>;
  }

  const publicDetail = !admin && !friendsOnly;
  const importButton = maps && !maps.some(m => m.id === id) && <button className="button"
    onClick={() => setSelection({})}>{publicDetail ? '로드맵 전체 가져오기' : '내 로드맵으로 가져오기'}</button>;

  return <div className={publicDetail ? 'public-explore public-read' : 'public-explore'}>
    {!admin && <Link to={back} state={backState}>← {backLabel}</Link>}
    <PageTitle title={map?.title || '공개 로드맵 상세'}>{admin
      ? <div className="title-actions">
        {map && <RecommendButton primary map={map} auth={{ token, onUnauthenticated }} saved={(result, message) => {
          setMap(prev => prev && { ...prev, isRecommended: result.isRecommended, recommendationNote: result.recommendationNote });
          setNotice(message);
        }} />}
        <Link to={back} className="button secondary">{backLabel}</Link>
      </div>
      : <span className="badge">읽기 전용</span>}
      {publicDetail && map && !error && importButton}
    </PageTitle>
    {notice && <p role="status" className="callout">{notice}</p>}
    {error ? <section className="panel" role="alert"><p>{error}</p>
      {error !== unavailable && <button className="button secondary" onClick={() => {
        setError(''); setAttempt(n => n + 1);
      }}>다시 시도</button>}
    </section> : !map ? <p role="status">계획을 불러오는 중입니다.</p> : <>
      <section className="panel shared-summary"><MapInfo map={map} detail /></section>
      {listError && <p role="alert">내 로드맵 목록을 불러오지 못했습니다. <button className="button secondary"
        onClick={() => { setListError(false); setListRetry(n => n + 1); }}>다시 조회</button></p>}
      {!publicDetail && importButton && <div className="actions">{importButton}</div>}
      {publicDetail && importButton && <p className="public-import-hint">전체는 비공개로 복사됩니다. 한 장만 가져오려면 학기별 카드를 선택하세요.</p>}
      <RoadmapBoard terms={map.terms} {...(canImport ? { onInspect: setSelection } : { token, onUnauthenticated })} />
      {selection && <ImportDialog {...{ map, maps, selection, refresh }} auth={{ token, onUnauthenticated }} onClose={closeImport} />}
      <CareerTimeline goals={map.milestones} />
    </>}
  </div>;
}
