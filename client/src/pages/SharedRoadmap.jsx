import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { isRoadmapId } from '../api.js';
import { authorTypes, publicError, sharedRoadmap, unavailable, visibilityLabels } from '../publicRoadmaps.js';
import { itemLabel } from '../roadmapBoard.js';
import { TERM_LABELS } from '../trackInfo.js';
import PageTitle from '../components/PageTitle.jsx';
import CareerTimeline from '../components/CareerTimeline.jsx';
import RoadmapBoard from '../components/RoadmapBoard.jsx';


export function MapInfo({ map, detail = false }) {
  const { author, visibility } = map;
  const date = new Date(map.updatedAt ?? NaN);
  return <>
    <div className="actions public-author">
      <span className="badge">{authorTypes[author.type] ?? '작성자'}</span>
      {map.isRecommended && <span className="badge amber">관리자 추천</span>}
      {author.displayName && <span className="public-name">{author.displayName}</span>}
      {detail && author.email && <a href={'mailto:' + author.email}>{author.email}</a>}
      <span>{visibilityLabels[visibility]}</span>
    </div>
    {!detail && <h3>{map.title}</h3>}
    <p className="public-job">{map.job?.name || '희망 직무 미설정'}</p>
    <div className="public-tracks">
      <span>1트랙 <b>{map.primaryTrack?.name || '정보 없음'}</b></span>
      <span>2트랙 <b>{map.secondaryTrack?.name || '정보 없음'}</b></span>
    </div>
    {detail && map.isRecommended && map.recommendationNote && <p className="callout">추천 이유 · {map.recommendationNote}</p>}
    <div className="split public-meta">
      <span>가져오기 {map.importCount}회</span>
      {Number.isFinite(date.getTime()) && <time dateTime={map.updatedAt}>{date.toLocaleDateString('ko-KR')} 수정</time>}
    </div>
  </>;
}

function CardDetail({ selection: { item, title }, terms, onClose }) {
  const dialog = useRef(null);
  const term = terms.find(t => t.id === item.termId);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  function close() {
    dialog.current.close();
    onClose();
  }
  return <dialog className="item-dialog public-dialog" ref={dialog} aria-labelledby="shared-title"
    onCancel={e => { e.preventDefault(); close(); }}>
    <span className="badge">{itemLabel(item.kind)}</span>
    <h2 id="shared-title">{title}</h2>
    <p>{term.planYear}학년 · {TERM_LABELS[term.termCode]}</p>
    {item.kind === 'COURSE' && <p>{item.courseCode} {Number.isFinite(item.credits) && ' · ' + item.credits + '학점'}</p>}
    <div className="split"><small>공유 카드 · 읽기 전용</small>
      <button className="button secondary" onClick={close}>닫기</button></div>
  </dialog>;
}

export default function SharedRoadmap({ id, auth: { token, onUnauthenticated }, back }) {
  const [map, setMap] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState(null);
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
    <Link to={back}>← 공개 로드맵 목록</Link>
    <PageTitle title={map?.title || '공개 로드맵 상세'}><span className="badge">읽기 전용</span></PageTitle>
    {error ? <section className="panel" role="alert"><p>{error}</p>
      {error !== unavailable && <button className="button secondary" onClick={() => {
        setError(''); setAttempt(n => n + 1);
      }}>다시 시도</button>}
    </section> : !map ? <p role="status">계획을 불러오는 중입니다.</p> : <>
      <section className="panel shared-summary"><MapInfo map={map} detail /></section>
      <RoadmapBoard terms={map.terms} onInspect={setSelection} />
      {selection && <CardDetail selection={selection} terms={map.terms} onClose={() => setSelection(null)} />}
      <CareerTimeline goals={map.milestones} />
    </>}
  </div>;
}
