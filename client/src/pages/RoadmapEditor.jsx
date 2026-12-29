import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import RemainingRequirements from '../components/RemainingRequirements.jsx';
import { getRoadmap } from '../api.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import CareerTimeline from '../components/CareerTimeline.jsx';
import MilestoneSuggestions from '../components/MilestoneSuggestions.jsx';
import RecommendButton, { isOpen } from '../components/RecommendButton.jsx';
import RoadmapPlanDialog from '../components/RoadmapPlanDialog.jsx';
import RoadmapBoard from '../components/RoadmapBoard.jsx';
import VisibilitySettings from '../components/VisibilitySettings.jsx';

// 관리자는 학적이 없어 졸업요건 영역을 빼고 추천 로드맵 관리 화면으로 돌아감
export default function RoadmapEditor({ admin, isSample, token, onUnauthenticated }) {
  const { id } = useParams();
  const [revision, refreshGraduationSimulation] = React.useReducer(n => n + 1, 0);
  const { courseSaved: saved, focusTerm } = useLocation().state ?? {};
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState(null);
  const [recommended, setRecommended] = useState('');
  const [unchosen, setUnchosen] = useState([]);
  const trigger = React.useRef(null);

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
  const ready = !!roadmap;
  useEffect(() => {
    if (!ready || !focusTerm) return;
    const target = document.getElementById('term-' + focusTerm);
    target?.focus();
    target?.scrollIntoView({ block: 'center' });
  }, [ready, focusTerm]);

  function openPlan(value) {
    trigger.current = document.activeElement;
    setNotice(null);
    setSelection(value);
  }

  function closePlan() {
    setSelection(null);
    requestAnimationFrame(() => {
      if (trigger.current?.isConnected && !trigger.current.disabled) trigger.current.focus();
      else document.getElementById('plan-notice')?.focus();
    });
  }

  function refresh(data, message) {
    setState({ status: 'ready', data });
    const year = selection?.options || selection?.term ? selection.year : null;
    setNotice(message ? { message, year } : null);
    if (message) closePlan();
  }
  return <div className="roadmap-detail">
    <PageTitle title={roadmap?.title ?? '로드맵 상세'}>
      {admin ? <div className="title-actions">
        {roadmap && <RecommendButton primary map={{ ...roadmap, isMine: true }} auth={{ token, onUnauthenticated }}
          saved={({ visibility, isRecommended, recommendationNote }, message) => {
            setState(prev => ({ ...prev, data: { ...prev.data, visibility, isRecommended, recommendationNote } }));
            setRecommended(message);
          }} />}
        <Link to="/admin/roadmaps" className="button secondary">추천 로드맵 관리</Link>
      </div> : <>
        {roadmap && <Link to={`/graduation?roadmapId=${id}`} className="button">졸업요건 자세히 보기</Link>}
        <Link to="/roadmaps" className="button secondary">내 로드맵 목록</Link>
      </>}
    </PageTitle>
    {recommended && <p role="status" className="callout">{recommended}</p>}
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
          {roadmap.isRepresentative && !admin && <span className="badge">대표 로드맵</span>}
          {admin ? <span className="badge">{isOpen(roadmap) ? visibilityLabels[roadmap.visibility] : '비공개'}</span>
            : <VisibilitySettings roadmap={roadmap} auth={{ token, onUnauthenticated }} update={refresh} />}
        </div>
      </section>
      {!admin && <RemainingRequirements isSample={isSample} id={id} revision={revision} token={token} onUnauthenticated={onUnauthenticated} onUnchosen={setUnchosen} />}
      <RoadmapBoard roadmapId={id} terms={roadmap.terms} token={token} onUnauthenticated={onUnauthenticated}
        refresh={refresh} openPlan={openPlan} notice={notice} refreshGraduationSimulation={refreshGraduationSimulation} unchosen={unchosen} />
      {notice && !notice.year && <p role="status" id="plan-notice" tabIndex={-1} className="callout">{notice.message}</p>}
      <CareerTimeline goals={roadmap.milestones} open={openPlan} />
      {/* ROAD-04: 희망 직무가 있는 학생 로드맵만 선배 마일스톤 추천 */}
      {!admin && roadmap.job && <MilestoneSuggestions roadmapId={id} job={roadmap.job} goals={roadmap.milestones}
        refresh={refresh} token={token} onUnauthenticated={onUnauthenticated} />}
      {selection && <RoadmapPlanDialog selection={selection} roadmapId={id} token={token}
        onUnauthenticated={onUnauthenticated} close={closePlan} refresh={refresh} />}
    </>}
  </div>;
}
