import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { caseItems, roadmapPath } from '../communityApi.js';
import { MapInfo } from '../pages/SharedRoadmap.jsx';

export default function CommunityRoadmaps({ selected, related, result, alumni, featured, community, feedReady }) {
  const { data, error, retry } = result;
  const items = caseItems(data?.items, alumni ? featured?.items ?? [] : undefined);
  const label = alumni ? '졸업생 로드맵' : '추천 로드맵';
  const cards = useRef(null);
  const storageKey = 'community-scroll-' + community.key;
  useEffect(() => {
    if (!cards.current || !feedReady) return;
    const [source, y, left] = (sessionStorage.getItem(storageKey) ?? '').split(':');
    if (source === label) {
      cards.current.scrollLeft = Number(left) || 0;
      window.scrollTo(0, Number(y));
      sessionStorage.removeItem(storageKey);
    }
  }, [storageKey, label, data, feedReady]);

  if (error) return <div className="cm-cases split" role="alert">
    <span>{label}을 불러오지 못했어요.</span>
    <button className="cm-link" type="button" onClick={retry}>다시 시도</button>
  </div>;
  if (!data) return <p role="status" className="cm-cases">{label}을 불러오는 중…</p>;
  if (!items.length) return null;

  const list = roadmapPath(selected, related, alumni ? 'alumni' : undefined);
  const search = list.split('?')[1] ?? '';
  return <section className="cm-cases" aria-label={label}
    onClick={e => {
      if (e.target.closest('a') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        sessionStorage.setItem(storageKey, [label, window.scrollY, cards.current.scrollLeft].join(':'));
      }
    }}>
    <div className="split">
      <h2>{alumni ? '선배들은 어떻게 계획했을까요?' : selected === 'all' ? '추천 로드맵' : '이 트랙의 추천 로드맵'}</h2>
      <Link className="cm-link" to={list}>관련 로드맵 더보기</Link>
    </div>
    {data.sameFirstTrack && <p>선택한 조합의 사례가 없어 같은 제1트랙의 {label}을 보여드려요.</p>}
    <div className="cm-maps" ref={cards}>
      {items.map(map => <Link key={map.id} state={{ community }} to={{ pathname: '/public/roadmaps/' + map.id, search }}>
        <MapInfo map={map} compact />
      </Link>)}
    </div>
  </section>;
}
