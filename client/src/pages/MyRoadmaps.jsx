import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { visibilityLabels } from '../publicRoadmaps.js';
import PageTitle from '../components/PageTitle.jsx';
import RoadmapActions from '../components/RoadmapActions.jsx';
import { apiRequest, getMyRoadmaps } from '../api.js';
import { creditBar, graduationSummary } from '../homeSummary.js';

// 로드맵별 졸업 판정과 학점 진행률. 하나를 불러오지 못해도 목록과 다른 로드맵은 그대로 표시
function RoadmapCredits({ id, token, onUnauthenticated }) {
  const [state, setState] = useState({});
  useEffect(() => {
    let active = true;
    apiRequest('/roadmaps/' + id + '/graduation-simulation', { token, onUnauthenticated })
      .then(data => { if (active) setState({ summary: graduationSummary(data) }); })
      .catch(error => { if (active && error.status !== 401) setState({ error }); });
    return () => { active = false; };
  }, [id, token, onUnauthenticated]);

  const { summary, error } = state;
  if (error) return <p className="muted">졸업 판정을 불러오지 못했습니다.</p>;
  if (!summary) return <p className="muted" role="status">졸업 판정을 계산하는 중입니다.</p>;
  const bar = creditBar(summary);
  return <>
    <div>
      <span className="badge" data-verdict={summary.verdict}>{summary.verdict}</span>
      {bar && <span>취득 <b>{summary.actual}</b> → 계획 반영 <b>{summary.withPlan}</b> / {summary.required}학점</span>}
    </div>
    {bar && <div className="credit-bar" aria-hidden="true">
      <span style={{ width: bar.earned + '%' }} /><span style={{ width: bar.planned + '%' }} />
    </div>}
  </>;
}

// S-09 내 로드맵 목록. 졸업생은 이미 졸업해 졸업 판정과 학점을 표시하지 않음
export default function MyRoadmaps({ alumni, token, onUnauthenticated }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const noticeRef = useRef(null);

  useEffect(() => {
    let active = true;
    getMyRoadmaps(token, onUnauthenticated).then(body => {
      if (!active) return;
      if (!Array.isArray(body?.items)) throw new Error('로드맵 목록 응답 형식을 확인해야 합니다.');
      // 홈 요약의 기준인 대표 로드맵을 맨 위에 표시
      setState({ status: 'ready', items: [...body.items].sort((a, b) => b.isRepresentative - a.isRepresentative) });
    }).catch(error => {
      if (active && error.status !== 401) setState({ status: 'error', message: error.message });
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
      : <><ul className="records">{state.items.map(item => <li className="panel" key={item.id}>
        <div className="roadmap-summary">
          <div>
            <h2><Link to={`/roadmaps/${encodeURIComponent(item.id)}/edit`}>{item.title}</Link></h2>
            {item.isRepresentative && <span className="badge amber">대표</span>}
            <span className="badge">{visibilityLabels[item.visibility]}</span>
          </div>
          <p>{[item.primaryTrack, item.secondaryTrack, item.job].filter(Boolean).map(part => part.name).join(' / ')}</p>
          {!alumni && <RoadmapCredits id={item.id} token={token} onUnauthenticated={onUnauthenticated} />}
        </div>
        <RoadmapActions roadmap={item} others={state.items.length > 1} auth={{ token, onUnauthenticated }} done={changed} />
      </li>)}</ul>
        {!alumni && <p className="muted">학점, 교양, 비교과로 계산한 결과이며 학교 공식 판정이 아닙니다.</p>}</>)}
  </>;
}
