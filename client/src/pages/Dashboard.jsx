import React, { useCallback } from 'react';
import { Link } from 'react-router';
import { UpcomingEvents } from '../components/AcademicEvents.jsx';
import FreshmanSteps from '../components/FreshmanSteps.jsx';
import HomeCard, { useHome } from '../components/HomeCard.jsx';
import NewRoadmapDialog from '../components/NewRoadmapDialog.jsx';
import PageTitle from '../components/PageTitle.jsx';
import SimilarCourses from '../components/SimilarCourses.jsx';
import Tip from '../components/Tip.jsx';
import { WITH_PLAN_HELP } from '../graduation.js';
import { alumniCasesLink, creditBar, loadAlumniCases, loadAlumniHome, loadMainRoadmap, loadStudyNumbers, sharedWithJuniors, shareHint } from '../homeSummary.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import './home.css';

const names = (...items) => items.filter(Boolean).map(item => item.name).join(' / ');
const noMain = <>
  <p>대표 로드맵을 정하면 여기에 보여요.</p>
  <div className="actions"><Link to="/roadmaps" className="button">대표 로드맵 정하기</Link></div>
</>;

// 대표 로드맵의 졸업 판정과 학점 진행률
function MainRoadmap({ state }) {
  return <HomeCard title="대표 로드맵" state={state}>{({ roadmap, credits, error }) => {
    if (!roadmap) return noMain;
    const bar = credits && creditBar(credits);
    return <>
      <div>
        <h3>{roadmap.title}</h3>
        <p className="muted">{names(roadmap.primaryTrack, roadmap.secondaryTrack, roadmap.job)}</p>
      </div>
      {error && <p className="muted">졸업 판정을 불러오지 못했어요.</p>}
      {credits && <div className="home-credits">
        <div><span className="badge" data-verdict={credits.verdict}>
          <Tip text="학업이수가이드의 학점, 교양, 비교과 기준으로 계산했어요.">{credits.verdict}</Tip></span></div>
        {bar && <>
          <p>취득 <b>{credits.actual}</b> → <Tip text={WITH_PLAN_HELP}>계획 반영</Tip> <b>{credits.withPlan}</b> / {credits.required}학점</p>
          <div className="credit-bar" aria-hidden="true">
            <span style={{ width: bar.earned + '%' }} /><span style={{ width: bar.planned + '%' }} />
          </div>
        </>}
        {credits.missing > 0 && <p>부족한 졸업 요건 <b>{credits.missing}개</b></p>}
      </div>}
      <div className="actions">
        <Link to={'/roadmaps/' + roadmap.id + '/edit'} className="button">로드맵 편집</Link>
        <Link to={'/graduation?roadmapId=' + roadmap.id} className="button secondary">졸업 시뮬레이션</Link>
      </div>
    </>;
  }}</HomeCard>;
}

// 숫자 하나씩 보여 주고 카드 전체를 누르면 해당 화면으로 이동
function StudyNumbers({ freshman, token, onUnauthenticated }) {
  const { data, error, reload } = useHome(useCallback(
    () => loadStudyNumbers({ token, onUnauthenticated }, freshman), [token, onUnauthenticated, freshman]));
  if (error) return <section className="panel split" role="alert">{error.message}
    <button type="button" className="button secondary" onClick={reload}>다시 시도</button></section>;
  const cards = [
    freshman && ['취득 학점', '/academic', data?.credits, '학점'],
    ['수강 중', '/academic', data?.taking, '과목'],
    ['비교과 포인트', '/academic?tab=activity', data?.points, data?.requiredPoints ? `/ ${data.requiredPoints}pt` : 'pt'],
    !freshman && [<Tip key="retake" text="C+ 이하를 받은 과목이에요.">재수강 가능</Tip>, '/retake', data?.retake, '과목', '재수강 가능'],
  ].filter(Boolean);
  return <section className="metrics home-numbers" aria-label="학업 현황">
    {cards.map(([label, to, value, unit, name = label]) => <div className="panel" key={to + unit}>
      <h2>{label}</h2>
      <Link to={to} aria-label={`${name} ${value ?? ''} ${unit}`}>{value ?? '-'} <small>{unit}</small></Link>
    </div>)}
  </section>;
}

function StudentHome({ profile, token, onUnauthenticated }) {
  const freshman = profile.effectiveMode === 'FRESHMAN';
  const main = useHome(useCallback(() => loadMainRoadmap({ token, onUnauthenticated }), [token, onUnauthenticated]));
  // 첫 로드맵 안내와 대표 로드맵 중 무엇을 보일지 정해질 때까지 기다려 화면이 바뀌며 깜빡이지 않게 함
  if (freshman && !main.data && !main.error) return <p role="status">불러오는 중이에요.</p>;
  const first = freshman && main.data?.empty;
  const events = <UpcomingEvents grade={profile.gradeLevel} roadmapId={main.data?.roadmap?.id} token={token} onUnauthenticated={onUnauthenticated} />;
  return <>
    {first ? <><FreshmanSteps />{events}<NewRoadmapDialog profile={profile} token={token} onUnauthenticated={onUnauthenticated} /></>
      : <div className="dashboard-grid"><MainRoadmap state={main} />{events}</div>}
    <StudyNumbers freshman={freshman} token={token} onUnauthenticated={onUnauthenticated} />
    {!freshman && <SimilarCourses roadmapId={main.data?.roadmap?.id} token={token} onUnauthenticated={onUnauthenticated} />}
  </>;
}

// 졸업생에게 맞지 않는 학사일정, 재수강, 졸업 판정은 제외
function AlumniHome({ profile, token, onUnauthenticated }) {
  const home = useHome(useCallback(() => loadAlumniHome({ token, onUnauthenticated }), [token, onUnauthenticated]));
  const cases = useHome(useCallback(() => loadAlumniCases(profile, { token, onUnauthenticated }), [profile, token, onUnauthenticated]));
  return <div className="dashboard-grid">
    <HomeCard title="졸업 후 목표" state={home}>{({ roadmap, goals }) => !roadmap ? noMain : <>
      <div>
        <div className="home-map-title"><h3>{roadmap.title}</h3>
          <span className="badge"><Tip text={shareHint(roadmap.visibility)}>{visibilityLabels[roadmap.visibility]}</Tip></span></div>
        <p className="muted">{names(roadmap.primaryTrack, roadmap.secondaryTrack, roadmap.job)}</p>
      </div>
      {goals.length ? <ol className="goal-list">{goals.map(goal => <li key={goal.id}>
        <span>{goal.yearAfterGraduation}년차</span>{goal.title}
      </li>)}</ol> : <p>아직 목표가 없어요.</p>}
      {!sharedWithJuniors(roadmap.visibility) && <p className="muted">공개하면 후배들에게 도움이 돼요.</p>}
      <div className="actions"><Link to={'/roadmaps/' + roadmap.id + '/edit'} className="button">목표 편집</Link></div>
    </>}</HomeCard>
    <HomeCard title="졸업생 로드맵" state={cases} link={<Link to={alumniCasesLink(profile)}>더보기</Link>}>
      {items => items.length ? <ul className="home-cases">{items.map(item => <li key={item.id}>
        <Link to={'/public/roadmaps/' + item.id}>{item.title}</Link>
        <p className="muted">{names(item.primaryTrack, item.secondaryTrack, item.job)}</p>
      </li>)}</ul> : <p>아직 공개된 로드맵이 없어요.</p>}
    </HomeCard>
  </div>;
}

export default function Dashboard({ profile, token, onUnauthenticated }) {
  const alumni = profile.role === 'ALUMNI';
  const term = alumni ? '졸업생' : profile.gradeLevel && [profile.gradeLevel + '학년', profile.currentTermCode && profile.currentTermCode + '학기'].filter(Boolean).join(' ');
  const tracks = names(profile.actualPrimaryTrack, profile.actualSecondaryTrack) || profile.department?.name;
  const Home = alumni ? AlumniHome : StudentHome;
  return <>
    <PageTitle title={profile.displayName ? `${profile.displayName}님의 홈` : '홈'}>
      <p className="home-profile">{[term, tracks].filter(Boolean).join(' / ')}</p>
      {alumni && <Link to="/academic" className="home-records">이수 내역 보기</Link>}
    </PageTitle>
    <Home profile={profile} token={token} onUnauthenticated={onUnauthenticated} />
  </>;
}
