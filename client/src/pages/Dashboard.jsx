import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import ProfileStrip from '../components/ProfileStrip.jsx';
import { UpcomingEvents } from '../components/AcademicEvents.jsx';
import SimilarCourses from '../components/SimilarCourses.jsx';
import { alumniCasesLink, careerGoals, graduationSummary, loadAlumniHome, loadEnrolledHome, shareHint } from '../homeSummary.js';
import { goalKinds } from '../roadmapPlans.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import './home.css';
import FreshmanSteps from '../components/FreshmanSteps.jsx';

const modeContent = {
  FRESHMAN: { title: '트랙을 살펴보고 첫 계획을 준비하세요', detail: '나에게 맞는 트랙을 찾고 조합을 비교한 뒤 로드맵을 만들어 보세요.' },
  ENROLLED: { title: '학기 계획을 이어가세요', detail: '본인 학적과 트랙을 확인하고 내 로드맵으로 이동하세요.' },
  JOB_SEEKER: { title: '졸업 후 진로 계획을 이어가세요', detail: '졸업 후 5년 목표를 정리하고, 공개하면 후배들의 진로 사례가 돼요.' },
};

const failed = <p className="form-error">불러오지 못했어요.</p>;

// 재학생 홈 카드(S-03, TODO-05): 대표 로드맵 졸업 요약, 다가오는 학사일정(#83), 재수강 가능 과목, 비슷한 학생 추천 과목(RECO-02), 학업 현황
function EnrolledCards({ profile, token, onUnauthenticated }) {
  const [home, setHome] = useState(null);
  useEffect(() => {
    let active = true;
    loadEnrolledHome({ token, onUnauthenticated }).then(data => { if (active) setHome(data); });
    return () => { active = false; };
  }, [token, onUnauthenticated]);
  const grad = home && graduationSummary(home.simulation.data);
  const retakeCount = home?.retake.data?.items?.length;

  return <div className="dashboard-grid home-cards">
    <section className="panel">
      <h2>대표 로드맵</h2>
      {!home ? <p role="status">불러오는 중…</p> : home.maps.error ? failed : !home.roadmap ? <>
        <p>대표 로드맵이 없어요. 내 로드맵에서 하나를 대표로 정하면 여기에 졸업 요약이 보여요.</p>
        <Link to="/roadmaps">내 로드맵 →</Link>
      </> : <>
        <p><b>{home.roadmap.title}</b></p>
        {home.simulation.error ? failed : grad && <>
          <p><span className="badge" data-verdict={grad.verdict}>{grad.verdict}</span></p>
          {grad.actual != null && <p>취득 <b>{grad.actual}</b> → 계획 반영 <b>{grad.withPlan}</b> / {grad.required ?? '—'}학점</p>}
          {grad.missing > 0 && <p>계획 반영 후에도 부족한 요건 {grad.missing}개</p>}
          <small>학점·교양·비교과 계산 기준 · 학교 공식 판정 아님</small>
        </>}
        <div className="actions">
          <Link to={'/graduation?roadmapId=' + home.roadmap.id}>졸업 시뮬레이션 →</Link>
          <Link to={'/roadmaps/' + home.roadmap.id + '/edit'}>로드맵 수정 →</Link>
        </div>
      </>}
    </section>
    <UpcomingEvents grade={profile.gradeLevel} token={token} onUnauthenticated={onUnauthenticated} />
    <section className="panel">
      <h2>재수강</h2>
      {!home ? <p role="status">불러오는 중…</p> : home.retake.error ? failed : <>
        <p>{retakeCount ? <>재수강할 수 있는 과목 <b>{retakeCount}개</b> (C+ 이하)</> : '재수강 대상 과목이 없어요.'}</p>
        <Link to="/retake">재수강 시뮬레이션 →</Link>
      </>}
    </section>
    <section className="panel">
      <h2>학업 현황</h2>
      <p>과목별 이수 상태와 취득 학점, 비교과 인정 포인트를 확인하세요.</p>
      <Link to="/academic">이수 내역 보기 →</Link>
    </section>
    <SimilarCourses token={token} onUnauthenticated={onUnauthenticated} />
  </div>;
}

// 졸업생 홈 카드(UI 점검 10번): 대표 로드맵의 졸업 후 목표, 공개 범위와 다음 행동, 커뮤니티 사례. 졸업생에게 맞지 않는 학사일정은 빼고 학업 현황은 둠
function AlumniCards({ profile, token, onUnauthenticated }) {
  const [home, setHome] = useState(null);
  useEffect(() => {
    let active = true;
    loadAlumniHome({ token, onUnauthenticated }).then(data => { if (active) setHome(data); });
    return () => { active = false; };
  }, [token, onUnauthenticated]);
  const roadmap = home?.roadmap;
  const goals = home?.goals ?? [];

  return <div className="dashboard-grid home-cards">
    <section className="panel">
      <h2>졸업 후 목표</h2>
      {!home ? <p role="status">불러오는 중…</p> : home.error ? failed : !roadmap ? <>
        <p>대표 로드맵이 없어요. 내 로드맵에서 하나를 대표로 정하면 여기에 목표가 보여요.</p>
        <Link to="/roadmaps">내 로드맵 →</Link>
      </> : <>
        <p><b>{roadmap.title}</b>{roadmap.job && <> · {roadmap.job.name}</>}</p>
        {goals.length ? <ol className="goal-list">{goals.map(g => <li key={g.id}>
          <small>졸업 후 {g.yearAfterGraduation}년차 · {goalKinds[g.kind] ?? g.kind}</small> {g.title}
        </li>)}</ol> : <p>아직 졸업 후 목표가 없어요. 1~5년차 목표를 넣어 보세요.</p>}
        <Link to={'/roadmaps/' + roadmap.id + '/edit'}>목표 수정 →</Link>
      </>}
    </section>
    <section className="panel">
      <h2>후배에게 공개</h2>
      {!home ? <p role="status">불러오는 중…</p> : home.error ? failed : !roadmap ? <p>대표 로드맵을 정하면 공개 범위를 바꿀 수 있어요.</p> : <>
        <p><span className="badge">{visibilityLabels[roadmap.visibility] ?? roadmap.visibility}</span></p>
        <p>{shareHint(roadmap.visibility)}</p>
        <Link to={'/roadmaps/' + roadmap.id + '/edit'}>공개 설정 바꾸기 →</Link>
      </>}
    </section>
    <section className="panel">
      <h2>다른 선배들의 사례</h2>
      <p>{profile.actualPrimaryTrack ? `${profile.actualPrimaryTrack.name}을 1트랙으로 고른 졸업생들이` : '졸업생들이'} 공개한 로드맵과 졸업 후 목표를 볼 수 있어요.</p>
      <div className="actions">
        <Link to={alumniCasesLink(profile)}>졸업생 공개 로드맵 →</Link>
        <Link to="/community">커뮤니티 →</Link>
      </div>
    </section>
    <section className="panel">
      <h2>학업 현황</h2>
      <p>과목별 이수 상태와 취득 학점, 비교과 인정 포인트를 확인하세요.</p>
      <Link to="/academic">이수 내역 보기 →</Link>
    </section>
  </div>;
}

export default function Dashboard({ profile, token, onUnauthenticated }) {
  const content = modeContent[profile.effectiveMode];
  return <>
    <PageTitle title={profile.displayName ? `${profile.displayName}님의 홈` : '홈'} />
    {profile.isSample && <p className="sample-notice">시연용 계정 정보입니다. 공식 학사 판정으로 사용할 수 없습니다.</p>}
    <ProfileStrip profile={profile} />
    {content ? <section className="callout split">
      <div><h2>{content.title}</h2><p>{content.detail}</p></div>
      {profile.effectiveMode === 'FRESHMAN' ? <FreshmanSteps /> : <Link to="/roadmaps" className="button">내 로드맵 →</Link>}
    </section> : <section className="panel" role="status">
      <h2>표시 모드를 확인할 수 없습니다</h2>
      <p>계정의 effectiveMode 값이 필요합니다. 관리자에게 문의해 주세요.</p>
    </section>}
    {profile.effectiveMode === 'ENROLLED' && token
      ? <EnrolledCards profile={profile} token={token} onUnauthenticated={onUnauthenticated} />
      : profile.role === 'ALUMNI' && token
        ? <AlumniCards profile={profile} token={token} onUnauthenticated={onUnauthenticated} />
        : <>
        <UpcomingEvents grade={profile.gradeLevel} token={token} onUnauthenticated={onUnauthenticated} />
        <section className="panel">
          <h2>학업 현황</h2>
          <p>과목별 이수 상태와 취득 학점, 비교과 인정 포인트를 확인하세요.</p>
          <Link to="/academic">이수 내역 보기 →</Link>
        </section>
      </>}
  </>;
}
