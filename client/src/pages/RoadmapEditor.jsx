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
import RoadmapSheet from '../components/RoadmapSheet.jsx';
import Tip from '../components/Tip.jsx';
import VisibilitySettings from '../components/VisibilitySettings.jsx';

// 관리자는 학적이 없고 졸업생은 이미 졸업해 졸업 요건 영역을 뺌
export default function RoadmapEditor({ admin, profile, token, onUnauthenticated, currentTerm = null }) {
  const { id } = useParams();
  const alumni = profile.role === 'ALUMNI';
  const [revision, refreshGraduationSimulation] = React.useReducer(n => n + 1, 0);
  const { courseSaved: saved, focusTerm } = useLocation().state ?? {};
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState(null);
  const [recommended, setRecommended] = useState('');
  const [unchosen, setUnchosen] = useState([]);
  const [saving, setSaving] = useState(false);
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
        message: unavailable ? '없는 로드맵이거나 볼 수 없는 로드맵이에요.' : error.message,
        retry: !unavailable && error.status !== 400,
      });
    });
    return () => { active = false; };
  }, [id, token, onUnauthenticated, attempt]);

  const roadmap = state.data;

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
    {!admin && <Link className="cm-back" to="/roadmaps">← 내 로드맵</Link>}
    <PageTitle title={roadmap?.title ?? '로드맵'}>
      {admin && <div className="title-actions">
        {roadmap && <RecommendButton primary map={{ ...roadmap, isMine: true }} auth={{ token, onUnauthenticated }}
          saved={({ visibility, isRecommended, recommendationNote }, message) => {
            setState(prev => ({ ...prev, data: { ...prev.data, visibility, isRecommended, recommendationNote } }));
            setRecommended(message);
          }} />}
        <Link to="/admin/roadmaps" className="button secondary">추천 로드맵 관리</Link>
      </div>}
      {!admin && roadmap && <button type="button" className="button secondary" aria-haspopup="dialog"
        onClick={() => setSaving(true)}>저장 및 인쇄</button>}
    </PageTitle>
    {recommended && <p role="status" className="callout">{recommended}</p>}
    {state.status === 'loading' && <p role="status">불러오는 중…</p>}
    {state.status === 'error' && <section className="panel" role="alert">
      {saved && <h2>과목은 추가했어요</h2>}
      <p>{state.message}</p>
      {state.retry && <button className="button secondary" type="button" onClick={() => {
        setState({ status: 'loading' });
        setAttempt(value => value + 1);
      }}>다시 시도</button>}
    </section>}
    {roadmap && <>
      <section className="panel split" aria-label="로드맵 정보">
        <strong>{[roadmap.primaryTrack, roadmap.secondaryTrack, roadmap.job].filter(Boolean).map(part => part.name).join(' / ')}</strong>
        <div className="actions">
          {roadmap.isRepresentative && !admin && <span className="badge main-map"><Tip text="홈 화면의 기준이 되는 로드맵이에요.">대표</Tip></span>}
          {admin ? <span className="badge">{isOpen(roadmap) ? visibilityLabels[roadmap.visibility] : '비공개'}</span>
            : <VisibilitySettings roadmap={roadmap} auth={{ token, onUnauthenticated }} update={refresh} />}
        </div>
      </section>
      {!admin && !alumni && <RemainingRequirements id={id} revision={revision} token={token} onUnauthenticated={onUnauthenticated} onUnchosen={setUnchosen} />}
      <RoadmapBoard roadmapId={id} terms={roadmap.terms} token={token} onUnauthenticated={onUnauthenticated}
        admin={admin} currentTerm={admin ? null : currentTerm} focusTerm={focusTerm}
        refresh={refresh} openPlan={openPlan} notice={notice} refreshGraduationSimulation={refreshGraduationSimulation} unchosen={unchosen} />
      {notice && !notice.year && <p role="status" id="plan-notice" tabIndex={-1} className="callout">{notice.message}</p>}
      <CareerTimeline goals={roadmap.milestones} open={openPlan} />
      {/* ROAD-04: 희망 직무가 있는 학생 로드맵만 선배 목표 추천 */}
      {!admin && roadmap.job && <MilestoneSuggestions roadmapId={id} job={roadmap.job} goals={roadmap.milestones}
        refresh={refresh} token={token} onUnauthenticated={onUnauthenticated} />}
      {saving && <RoadmapSheet roadmap={roadmap} profile={profile} currentTerm={currentTerm}
        token={token} onUnauthenticated={onUnauthenticated} onClose={() => setSaving(false)} />}
      {selection && <RoadmapPlanDialog selection={selection} roadmapId={id} admin={admin} token={token}
        onUnauthenticated={onUnauthenticated} close={closePlan} refresh={refresh} />}
    </>}
  </div>;
}
