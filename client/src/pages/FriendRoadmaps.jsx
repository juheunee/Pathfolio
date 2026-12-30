import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { isRoadmapId } from '../api.js';
import { friendLabel, friendMapsPath, friendsPath, watchFriendMaps } from '../friendRoadmaps.js';
import PageTitle from '../components/PageTitle.jsx';
import SharedRoadmap, { MapInfo } from './SharedRoadmap.jsx';
import './friends.css';
import './publicRoadmaps.css';

function Denied() {
  return <section className="panel friend-empty" role="alert">
    <strong>친구 로드맵에 접근할 수 없어요.</strong>
    <p>친구 관계가 변경되어 로드맵을 확인할 수 없어요.</p>
    <Link className="button secondary" to={friendsPath}>친구 관리로 돌아가기</Link>
  </section>;
}

export default function FriendRoadmaps({ auth, viewerId }) {
  const { friendshipId, roadmapId } = useParams();
  const { state } = useLocation();
  if (!isRoadmapId(friendshipId)) return <Denied />;
  const label = friendLabel(state, viewerId, friendshipId);
  const origin = label ? { viewerId, friendshipId, label } : null;
  if (roadmapId) return <SharedRoadmap id={roadmapId} auth={auth} friendsOnly
    back={friendMapsPath(friendshipId)} backState={origin} backLabel="친구 공개 로드맵" />;
  return <List auth={auth} id={friendshipId} origin={origin} />;
}

function List({ auth: { token, onUnauthenticated }, id, origin }) {
  const [page, setPage] = useState({ status: 'loading' });
  const requests = useRef(null);
  useEffect(() => {
    const watcher = watchFriendMaps(window, { token, onUnauthenticated }, id, setPage);
    requests.current = watcher;
    return () => watcher.stop();
  }, [id, token, onUnauthenticated]);

  if (page.status === 'denied') return <Denied />;
  const show = page.status === 'ready' || page.status === 'more';
  const count = show && page.items.length > 0 ? (page.nextCursor ? page.items.length + '+' : String(page.items.length)) : '';
  return <div className="public-explore public-browse friend-roadmaps">
    <Link className="cm-back" to={friendsPath}>← 친구 관리로 돌아가기</Link>
    <PageTitle title={show && origin ? origin.label + '님의 로드맵' : '친구 공개 로드맵'}>
      <span className="badge">친구 공개 전용</span>
      {count && <span className="friend-tab-count" aria-label={count + '개'}>{count}개</span>}
    </PageTitle>
    <p>친구에게 공개한 로드맵을 최신순으로 보여드려요. 시간표 공유 여부와 관계없이 열람할 수 있어요.</p>
    {show && <FriendCards page={page} id={id} origin={origin} />}
    <div className="public-footer">
      {page.status === 'failed' ? <div role="alert" className="panel friend-empty">
        <p>{page.more ? '추가 로드맵을 불러오지 못했어요. 첫 페이지부터 다시 확인해 주세요.'
          : '로드맵을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'}</p>
        <button type="button" className="button secondary" onClick={() => requests.current.load()}>다시 시도</button>
      </div> : page.status !== 'ready' ? <p role="status">
        {page.status === 'more' ? '로드맵을 더 불러오는 중…' : '로드맵을 불러오는 중…'}
      </p> : page.nextCursor && <button type="button" className="button secondary"
        onClick={() => requests.current.load(page.nextCursor)}>더 보기</button>}
    </div>
  </div>;
}

export function FriendCards({ page, id, origin }) {
  if (!page.items.length && !page.nextCursor) return <section className="panel friend-empty">
    <strong>아직 친구에게 공개한 로드맵이 없어요.</strong>
    <p>친구가 로드맵 공개 범위를 ‘친구 공개’로 설정하면 이곳에 표시돼요.</p>
    <Link className="button secondary" to={friendsPath}>친구 목록으로 돌아가기</Link>
  </section>;
  return <ul className="public-grid">
    {page.items.map(map => <li key={map.id}>
      <Link className="panel public-card" to={friendMapsPath(id) + '/' + map.id} state={origin}>
        <MapInfo map={map} />
      </Link>
    </li>)}
  </ul>;
}
