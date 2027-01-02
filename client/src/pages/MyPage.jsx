import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiRequest, getMyRoadmaps } from '../api.js';
import { canUseCommunity } from '../communityApi.js';
import { friendsPath } from '../friendRoadmaps.js';
import { friendCounts } from '../friendsApi.js';
import { NEW_ROADMAP_LINK } from '../newRoadmap.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import CommunityNotice from '../components/CommunityNotice.jsx';
import Icon from '../components/Icon.jsx';
import NewRoadmapDialog from '../components/NewRoadmapDialog.jsx';
import PageTitle from '../components/PageTitle.jsx';
import ReportRules from '../components/ReportRules.jsx';
import Tip from '../components/Tip.jsx';
import './community.css';
import './myPage.css';

const loadMaps = ({ token, onUnauthenticated }) => getMyRoadmaps(token, onUnauthenticated)
  .then(({ items }) => items.sort((a, b) => b.isRepresentative - a.isRepresentative));
const loadStatus = auth => apiRequest('/community/status', auth);

// 한 칸을 불러오지 못해도 나머지는 그대로 표시. 다시 불러오는 동안에는 이전 내용 유지
function useLoad(load, { token, onUnauthenticated }) {
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    load({ token, onUnauthenticated }).then(data => { if (active) setState({ data }); })
      .catch(error => { if (active && error.status !== 401) setState({ error }); });
    return () => { active = false; };
  }, [load, token, onUnauthenticated, attempt]);
  return { ...state, reload: () => setAttempt(value => value + 1) };
}

function Waiting({ error, reload }) {
  if (!error) return <p role="status" className="muted">불러오는 중이에요.</p>;
  return <div role="alert"><p>{error.message}</p>
    <button type="button" className="button secondary" onClick={reload}>다시 시도</button></div>;
}

function Rows({ items }) {
  return <dl className="my-rows">{items.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function gradeText({ role, gradeLevel, currentTermCode, admissionYear }) {
  const now = role === 'ALUMNI' ? '졸업' : gradeLevel == null ? '정보 없음'
    : gradeLevel + '학년' + (currentTermCode ? ' ' + currentTermCode + '학기' : '');
  return now + (admissionYear == null ? '' : ' (' + admissionYear + '년 입학)');
}

// 내 정보, 내 로드맵, 친구, 커뮤니티 이용 상태를 모은 조회 전용 화면. 수정은 각 화면에서 처리
export default function MyPage({ profile, ...auth }) {
  const maps = useLoad(loadMaps, auth);
  const friends = useLoad(friendCounts, auth);
  const community = useLoad(loadStatus, auth);
  const { department } = profile;
  const tracks = [profile.actualPrimaryTrack, profile.actualSecondaryTrack].filter(Boolean).map(track => track.name);

  return <>
    <PageTitle title="마이페이지" />
    <section className="panel" aria-labelledby="my-info">
      <h2 id="my-info">내 정보</h2>
      <Rows items={[
        ['이름', profile.displayName],
        ['학과', department ? [department.collegeName, department.name].filter(Boolean).join(' ') : '정보 없음'],
        ['아이디', profile.loginId],
        [profile.role === 'ALUMNI' ? '학적' : '학년', gradeText(profile)],
        ['이메일', profile.email ?? '정보 없음'],
        ['트랙', tracks.join(' / ') || '미선택'],
      ]} />
    </section>
    <div className="my-cards">
      <section className="panel" aria-labelledby="my-maps">
        <div className="split"><h2 id="my-maps">내 로드맵</h2>{maps.data?.length === 0
          ? <Link className="button" to={NEW_ROADMAP_LINK}>로드맵 만들기</Link>
          : <Link className="button secondary" to="/roadmaps">내 로드맵으로</Link>}</div>
        {!maps.data ? <Waiting {...maps} /> : maps.data.length === 0 ? <p className="muted">아직 로드맵이 없어요.</p>
          : <ul className="my-map-list">{maps.data.map(map => <li key={map.id}>
            <div>
              <Link to={`/roadmaps/${encodeURIComponent(map.id)}/edit`}>{map.title}</Link>
              {map.isRepresentative && <span className="badge main-map"><Tip text="홈 화면의 기준이 되는 로드맵이에요.">대표</Tip></span>}
              <span className="badge">{visibilityLabels[map.visibility]}</span>
            </div>
            {map.job && <p className="muted">{map.job.name}</p>}
          </li>)}</ul>}
      </section>
      <section className="panel" aria-labelledby="my-friends">
        <div className="split"><h2 id="my-friends">친구{friends.data && ' ' + friends.data.total + '명'}</h2><Link className="button secondary" to={friendsPath}>친구 관리</Link></div>
        {!friends.data ? <Waiting {...friends} />
          : friends.data.total > 0 && <Rows items={[['내 시간표를 볼 수 있는 친구', friends.data.sharing + '명']]} />}
      </section>
    </div>
    <section className="panel" aria-labelledby="my-community">
      <div className="my-status">
        <h2 id="my-community">커뮤니티 이용 상태</h2>
        {community.data && canUseCommunity(community.data) && <Tip text="정상">
          <span role="img" aria-label="정상" className="my-ok"><Icon name="check" /></span></Tip>}
        <ReportRules />
      </div>
      {community.data ? <>
        {community.data.hiddenCount > 0 && <Rows items={[['최근 1년 동안 숨겨진 횟수', community.data.hiddenCount + '회']]} />}
        <div className="community"><CommunityNotice status={community.data} auth={auth} onChange={community.reload} rules={false} /></div>
      </> : <Waiting {...community} />}
    </section>
    <NewRoadmapDialog profile={profile} {...auth} />
  </>;
}
