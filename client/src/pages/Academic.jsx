import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { creditDisplay, getAcademicProgress } from '../academicProgress.js';
import { getAcademicRecords, getExtracurricularRecords } from '../api.js';
import { academicView, activityView, amount } from '../academicRecords.js';
import { NEW_ROADMAP_LINK } from '../newRoadmap.js';
import { GENERAL_ELECTIVE_HELP } from '../terms.js';
import NewRoadmapDialog from '../components/NewRoadmapDialog.jsx';
import Tip from '../components/Tip.jsx';
import PageTitle from '../components/PageTitle.jsx';
import CourseRecords from '../components/CourseRecords.jsx';
import ActivityRecords from '../components/ActivityRecords.jsx';
import SemesterReflection from '../components/SemesterReflection.jsx';
import './academic.css';

const identity = data => data;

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
    <p className="form-error">{ledger.error}</p>
    <button className="button secondary" onClick={ledger.retry}>다시 시도</button>
  </div> : <p role="status">{label} 불러오는 중…</p>;
}

function CreditProgress({ progress, total }) {
  const { map, report } = progress.data ?? {};
  if (!progress.data) return <LedgerStatus label="학점 기준" ledger={progress} />;
  if (!map) return <div className="split"><p>로드맵을 만들면 졸업까지 남은 학점을 볼 수 있어요.</p>
    <Link className="button" to={NEW_ROADMAP_LINK}>로드맵 만들기</Link></div>;
  const rows = report.creditsByCategory;
  // 졸업생처럼 적용할 졸업 기준이 없는 계정은 아래 숫자만 표시
  if (!total) return null;
  return <>
    <div className="credit-heading">
      <h2><Tip text={`로드맵 '${map.title}'의 트랙 기준이에요. 수강 중인 과목과 계획은 빼고 세요.`}>취득 학점</Tip> <strong>{total.actual} / {total.required}</strong></h2>
      {total.left > 0 && <span>{total.left}학점 남음</span>}
      <Link className="button secondary" to={'/graduation?roadmapId=' + map.id}>졸업 시뮬레이션</Link>
    </div>
    <progress aria-label="졸업 기준 대비 취득 학점" max={total.required} value={Math.min(total.actual, total.required)} />
    <div className="credit-areas">
      {rows.filter(r => ['MAJOR_CREDITS', 'LIBERAL_CREDITS'].includes(r.key)).map(row => {
        const area = creditDisplay(row);
        return area && <span key={row.key}>{row.label} <b>{area.actual} / {area.required}</b>
          {area.left > 0 && <em> {area.left}학점 남음</em>}</span>;
      })}
      <span><Tip text={GENERAL_ELECTIVE_HELP}>일반선택</Tip> <b>{amount(report.generalElective?.actual, '학점')}</b></span>
    </div>

  </>;
}

export default function Academic({ profile, token, onUnauthenticated }) {
  const academic = useLedger(token, onUnauthenticated, getAcademicRecords, academicView);
  const activity = useLedger(token, onUnauthenticated, getExtracurricularRecords, activityView);
  const progress = useLedger(token, onUnauthenticated, getAcademicProgress, identity);
  // 홈의 비교과 포인트 카드에서 오면 비교과 탭부터 표시
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'activity' ? 'activity' : 'course');
  const [opened, setOpened] = useState(false);
  const showReflection = profile.role === 'STUDENT';
  const summary = academic.data?.summary;
  const report = progress.data?.report;
  const total = report?.basis && creditDisplay(report.creditsByCategory.find(row => row.key === 'TOTAL_CREDITS'));
  const metrics = [
    ['이수 완료', summary?.earned, '과목'],
    ['수강 중', summary?.taking, '과목', report?.inProgressCredits],
    ['재수강 중', summary?.retaking, '과목'],
    ['비교과', activity.data?.points.recognized, 'pt'],
  ];

  // 졸업 기준을 불러오는 동안에는 잠깐 나타났다 사라지지 않도록 조회가 끝난 뒤 판단
  if ((progress.data || progress.error) && (!total || (summary?.credits != null && summary.credits !== total.actual))) {
    metrics.unshift([total ? '성적 기록의 취득 학점' : '취득 학점', summary?.credits, '학점']);
  }

  return <div className="academic">
    <PageTitle title="학업 현황" />
    <NewRoadmapDialog profile={profile} token={token} onUnauthenticated={onUnauthenticated} />
    {tab !== 'reflection' && <>
      <section className="panel" aria-label="전체 학업 요약">
        <CreditProgress progress={progress} total={total} />
        <dl className="ledger-summary">
          {metrics.map(([label, value, unit, credits]) => <div key={label}>
            <dt>{label}</dt><dd>{amount(value)}{Number.isFinite(value) && <small>{unit}</small>}{credits > 0 && <small> ({credits}학점)</small>}</dd>
          </div>)}
        </dl>
        {academic.data && summary?.credits == null && <p role="status">확인할 수 없는 성적이 있어 합계를 표시하지 못했어요.</p>}
      </section>
    </>}
    <LedgerStatus label="교과" ledger={academic} />
    <LedgerStatus label="비교과" ledger={activity} />
    <div className="view-controls" role="group" aria-label="이수 내역 선택">
      <button aria-pressed={tab === 'course'} onClick={() => setTab('course')}>교과</button>
      <button aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}>비교과</button>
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
