import React from 'react';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import ProfileStrip from '../components/ProfileStrip.jsx';
import { UpcomingEvents } from '../components/AcademicEvents.jsx';

const modeContent = {
  FRESHMAN: { title: '트랙을 살펴보고 첫 계획을 준비하세요', detail: '아직 실제 트랙을 선택하지 않았다면 내 로드맵에서 계획을 시작할 수 있습니다.' },
  ENROLLED: { title: '학기 계획을 이어가세요', detail: '본인 학적과 트랙을 확인하고 내 로드맵으로 이동하세요.' },
  JOB_SEEKER: { title: '졸업 후 진로 계획을 이어가세요', detail: '5년 마일스톤과 공개 설정은 로드맵 편집 기능에서 연결될 예정입니다.' },
};

export default function Dashboard({ profile, token, onUnauthenticated }) {
  const content = modeContent[profile.effectiveMode];
  return <>
    <PageTitle title={profile.displayName ? `${profile.displayName}님의 홈` : '홈'} />
    {profile.isSample && <p className="sample-notice">시연용 계정 정보입니다. 공식 학사 판정으로 사용할 수 없습니다.</p>}
    <ProfileStrip profile={profile} />
    {content ? <section className="callout split">
      <div><h2>{content.title}</h2><p>{content.detail}</p></div>
      <Link to="/roadmaps" className="button">내 로드맵 →</Link>
    </section> : <section className="panel" role="status">
      <h2>표시 모드를 확인할 수 없습니다</h2>
      <p>계정의 effectiveMode 값이 필요합니다. 관리자에게 문의해 주세요.</p>
    </section>}
    <UpcomingEvents grade={profile.gradeLevel} token={token} onUnauthenticated={onUnauthenticated} />
    <section className="panel">
      <h2>학업 현황</h2>
      <p>과목별 이수 상태와 취득 학점, 비교과 인정 포인트를 확인하세요.</p>
      <Link to="/academic">이수 내역 보기 →</Link>
    </section>
  </>;
}
