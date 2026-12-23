import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { visibilityLabels } from '../publicRoadmaps.js';
import PageTitle from '../components/PageTitle.jsx';
import RoadmapActions from '../components/RoadmapActions.jsx';
import { getMyRoadmaps } from '../api.js';

export default function MyRoadmaps({ token, onUnauthenticated }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const noticeRef = useRef(null);

  useEffect(() => {
    let active = true;
    getMyRoadmaps(token, onUnauthenticated).then(body => {
      if (!active) return;
      if (!Array.isArray(body?.items)) throw new Error('로드맵 목록 응답 형식을 확인해야 합니다.');
      setState({ status: 'ready', items: body.items });
    }).catch(error => {
      if (active && error.status !== 401) setState({ status: 'error',
        message: error.status === 404 ? '서버에 로드맵 목록 API가 아직 연결되지 않았습니다.' : error.message });
    });
    return () => { active = false; };
  }, [token, onUnauthenticated, attempt]);

  // 누른 버튼이 사라질 수 있어 결과 안내로 초점 이동
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);

  // 저장 성공 후 안내 표시와 목록 재조회
  function changed(message) {
    setNotice(message);
    setAttempt(value => value + 1);
  }

  return <>
    <PageTitle title="내 로드맵">
      <Link className="button" to="/tracks/compare">트랙 비교로 로드맵 만들기</Link>
      <Link className="button secondary" to="/retake">재수강 시뮬레이션</Link>
    </PageTitle>
    {notice && <p role="status" tabIndex={-1} ref={noticeRef} className="callout">{notice}</p>}
    {state.status === 'loading' && <p role="status">로드맵을 확인하는 중입니다.</p>}
    {state.status === 'error' && <section className="panel" role="alert">
      <h2>로드맵을 불러오지 못했습니다</h2>
      <p>{state.message}</p>
      <button type="button" className="button secondary" onClick={() => { setState({ status: 'loading' }); setAttempt(value => value + 1); }}>다시 시도</button>
    </section>}
    {state.status === 'ready' && (state.items.length === 0
      ? <section className="panel"><h2>아직 만든 로드맵이 없습니다</h2><p>두 트랙을 비교하고 첫 로드맵을 만들어 보세요.</p></section>
      : <ul className="records">{state.items.map(item => <li className="panel" key={item.id}>
        <Link className="split roadmap-link" to={`/roadmaps/${encodeURIComponent(item.id)}/edit`}>
          <strong>{item.title}</strong>
          <span className="badge">{visibilityLabels[item.visibility]}</span><span>{item.isRepresentative ? '대표 로드맵' : '내 로드맵'} →</span>
        </Link>
        <RoadmapActions roadmap={item} others={state.items.length > 1} auth={{ token, onUnauthenticated }} done={changed} />
      </li>)}</ul>)}
  </>;
}
