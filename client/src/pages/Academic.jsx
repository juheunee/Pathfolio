import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getAcademicRecords, getExtracurricularRecords } from '../api.js';
import { academicView, activityView, amount } from '../academicRecords.js';
import PageTitle from '../components/PageTitle.jsx';
import ProfileStrip from '../components/ProfileStrip.jsx';
import CourseRecords from '../components/CourseRecords.jsx';
import ActivityRecords from '../components/ActivityRecords.jsx';
import SemesterReflection from '../components/SemesterReflection.jsx';
import './academic.css';


function useLedger(token, onUnauthenticated, request, transform) {
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState({});
    request(token, onUnauthenticated, signal).then(transform).then(data => {
      if (!signal.aborted) setState({ data });
    }).catch(error => {
      if (!signal.aborted && error.status !== 401) setState({ error: error.message });
    });
    return () => controller.abort();
  }, [token, onUnauthenticated, request, transform, attempt]);
  return { ...state, retry: () => setAttempt(n => n + 1) };
}

function LedgerStatus({ label, ledger }) {
  if (ledger.data) return null;
  return ledger.error ? <div className="panel split" role="alert">
    <p className="form-error">{label} 조회 실패 · {ledger.error}</p>
    <button className="button secondary" onClick={ledger.retry}>{label} 다시 시도</button>
  </div> : <p role="status">{label} 내역을 불러오는 중입니다.</p>;
}

export default function Academic({ profile, token, onUnauthenticated }) {
  const academic = useLedger(token, onUnauthenticated, getAcademicRecords, academicView);
  const activity = useLedger(token, onUnauthenticated, getExtracurricularRecords, activityView);
  const [tab, setTab] = useState('course');
  const [opened, setOpened] = useState(false);
  const showReflection = profile.role === 'STUDENT';
  const summary = academic.data?.summary;
  const sample = profile.isSample || academic.data?.sample || activity.data?.sample;
  const metrics = [
    ['총 취득 학점', summary?.credits, '학점'],
    ['이수 완료', summary?.earned, '과목'],
    ['수강 중', summary?.taking, '과목'],
    ['재수강 중', summary?.retaking, '과목'],
    ['비교과 인정', activity.data?.points.recognized, 'pt'],
  ];

  return <div className="academic">
    <PageTitle title="학업 현황">
      <span className="badge">{tab === 'reflection' ? '나만 보기' : '조회 전용'}</span>
      <Link to="/graduation" className="button">졸업 시뮬레이션</Link>
      <Link to="/courses" className="button secondary">교과목 검색 →</Link>
      {profile.role === 'STUDENT' && <Link to="/track-change" className="button secondary">트랙 변경 시뮬레이션</Link>}
    </PageTitle>
    {sample && <p className="sample-notice"><span className="badge amber">sample</span> 시연용 가상 정보가 포함되어 있습니다. 학교의 공식 학사 판정에 사용할 수 없습니다.</p>}
    {tab !== 'reflection' && <>
      <ProfileStrip profile={profile} />
      <section className="panel" aria-label="전체 학업 요약">
        <dl className="ledger-summary">
          {metrics.map(([label, value, unit]) => <div key={label}>
            <dt>{label}</dt><dd>{amount(value)} {Number.isFinite(value) && <small>{unit}</small>}</dd>
          </div>)}
        </dl>
        <p className="ledger-hint">전체 원장 기준입니다. 수강 중과 재수강 중은 따로 집계하며, 로드맵 계획과 완료 표시는 취득 학점에 포함하지 않습니다.</p>
        {academic.data && summary?.credits == null && <p role="status">과목별 확정 정보가 부족해 일부 합계를 표시할 수 없습니다.</p>}
      </section>
    </>}
    <LedgerStatus label="교과" ledger={academic} />
    <LedgerStatus label="비교과" ledger={activity} />
    <div className="view-controls" role="group" aria-label="이수 내역 선택">
      <button aria-pressed={tab === 'course'} onClick={() => setTab('course')}>교과 이수 내역</button>
      <button aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}>비교과 활동 내역</button>
      {showReflection && <button aria-pressed={tab === 'reflection'} onClick={() => {
        setOpened(true); setTab('reflection');
      }}>학기 회고</button>}
    </div>
    {showReflection && opened && academic.data && (activity.data || activity.error) && <div hidden={tab !== 'reflection'}>
      <SemesterReflection token={token} onUnauthenticated={onUnauthenticated}
        rows={academic.data.rows} activities={activity.data?.items} />
    </div>}
    {academic.data && <div hidden={tab !== 'course'}><CourseRecords rows={academic.data.rows} /></div>}
    {activity.data && tab === 'activity' && <ActivityRecords {...activity.data} />}
  </div>;
}
