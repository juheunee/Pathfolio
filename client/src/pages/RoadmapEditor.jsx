import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getRoadmap } from '../api.js';
import RoadmapBoard from '../components/RoadmapBoard.jsx';

const visibility = { FRIENDS: '친구 공개', PRIVATE: '비공개', PUBLIC: '전체 공개', ANONYMOUS: '익명 공개' };

export default function RoadmapEditor({ token, onUnauthenticated }) {
  const { id } = useParams();
  const saved = useLocation().state?.courseSaved;
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getRoadmap(token, id, onUnauthenticated).then(data => {
      if (active) setState({ status: 'ready', data });
    }).catch(error => {
      if (!active || error.status === 401) return;
      const unavailable = error.status === 403 || error.status === 404;
      setState({
        status: 'error',
        message: unavailable ? '로드맵이 없거나 조회 권한이 없습니다.' : error.message,
        retry: !unavailable && error.status !== 400,
      });
    });
    return () => { active = false; };
  }, [id, token, onUnauthenticated, attempt]);

  const roadmap = state.data;
  return <div className="roadmap-detail">
    <PageTitle title={roadmap?.title ?? '로드맵 상세'}>
      {roadmap && <Link to={`/graduation?roadmapId=${id}`} className="button">졸업 시뮬레이션</Link>}
      <Link to="/roadmaps" className="button secondary">내 로드맵 목록</Link>
    </PageTitle>
    {state.status === 'loading' && <p role="status">로드맵을 불러오는 중입니다.</p>}
    {state.status === 'error' && <section className="panel" role="alert">
      <h2>{saved ? "교과 카드는 저장됐지만 로드맵을 다시 불러오지 못했습니다." : "로드맵을 불러오지 못했습니다"}</h2>
      <p>{state.message}</p>
      {state.retry && <button className="button secondary" type="button" onClick={() => {
        setState({ status: 'loading' });
        setAttempt(value => value + 1);
      }}>다시 시도</button>}
    </section>}
    {roadmap && <>
      <section className="panel split" aria-label="로드맵 정보">
        <div className="actions">
          <strong>1트랙 · {roadmap.primaryTrack.name}</strong>
          <strong>2트랙 · {roadmap.secondaryTrack.name}</strong>
        </div>
        <div className="actions">
          {roadmap.isRepresentative && <span className="badge">대표 로드맵</span>}
          <span>{visibility[roadmap.visibility] ?? '공개 범위 확인 필요'}</span>
        </div>
      </section>
      <RoadmapBoard roadmapId={id} terms={roadmap.terms} token={token} onUnauthenticated={onUnauthenticated}
        refresh={data => setState({ status: 'ready', data })} />
      <section className="panel">
        <h2>졸업 후 마일스톤</h2>
        {roadmap.milestones.length ? <ul className="records">
          {roadmap.milestones.map(item => <li key={item.id}>
            <strong>졸업 후 {item.yearAfterGraduation}년차 · {item.title}</strong>
            {item.memo && <p>{item.memo}</p>}
          </li>)}
        </ul> : <p className="empty">등록된 마일스톤이 없습니다.</p>}
      </section>
    </>}
  </div>;
}
