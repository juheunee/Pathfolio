import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getTrackCourses } from '../api.js';
import { offeredSummary } from '../courseSearch.js';
import { NEW_ROADMAP_LINK } from '../newRoadmap.js';
import NewRoadmapDialog from '../components/NewRoadmapDialog.jsx';
import PopularJobs from '../components/PopularJobs.jsx';
import Tip from '../components/Tip.jsx';
import { CATEGORIES, CATEGORY_LABELS, RENAMED_2027 } from '../trackInfo.js';
import { TRACK_REQUIREMENT, requiredCredits, requirementTotal } from '../trackRequirement.js';

// S-07 트랙 분석(EXPL-02): 전공기초·전공필수·전공선택 탭별 과목과 내 이수 여부
export default function TrackDetail({ profile, token, onUnauthenticated }) {
  const { trackId } = useParams();
  const [state, setState] = useState({ status: 'loading' });
  const [tab, setTab] = useState('MAJOR_BASIC');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    getTrackCourses(token, trackId, onUnauthenticated).then(body => {
      if (!active) return;
      if (!body?.track || !Array.isArray(body.items)) throw new Error('트랙 과목 응답 형식을 확인해야 합니다.');
      setState({ status: 'ready', ...body });
    }).catch(error => {
      if (active && error.status !== 401) setState({ status: 'error', notFound: error.status === 404, message: error.message });
    });
    return () => { active = false; };
  }, [token, trackId, onUnauthenticated, attempt]);

  if (state.status === 'loading') return <p role="status">불러오는 중이에요.</p>;
  if (state.status === 'error') return <section className="panel" role="alert">
    <p>{state.message}</p>
    <div className="actions">
      <Link to="/explore/departments" className="button secondary">학과 둘러보기로</Link>
      {!state.notFound && <button type="button" className="button" onClick={() => setAttempt(v => v + 1)}>다시 시도</button>}
    </div>
  </section>;

  const { track, catalogYear, items } = state;
  const list = items.filter(c => c.recognitionCategory === tab);

  return <>
    <Link className="cm-back" to="/explore/departments">← 학과 둘러보기</Link>
    <PageTitle title={track.name}>
      <Link to={`/tracks/compare?first=${track.id}`} className="button secondary">다른 트랙과 비교</Link>
      <Link to={NEW_ROADMAP_LINK} className="button">로드맵 만들기</Link>
    </PageTitle>
    <div>
      <p className="muted">{track.department.collegeName} {track.department.name}{RENAMED_2027[track.name] && `, ${RENAMED_2027[track.name]}`}</p>
      {track.educationGoal && <p>{track.educationGoal}</p>}
    </div>

    <section className="panel">
      <h2>졸업하려면 <Tip text="24학번 이후 융합전공Ⅰ 기준이에요.">이 트랙에서 {requirementTotal()}학점</Tip></h2>
      <div className="req-bar" aria-hidden="true">{TRACK_REQUIREMENT.map(r =>
        <span key={r.category} style={{ flexGrow: r.credits }} className={tab === r.category ? 'selected' : undefined}>{r.credits}</span>)}</div>
      <div className="view-controls" role="group" aria-label="이수 구분">
        {CATEGORIES.map(cat => <button key={cat} type="button" aria-pressed={tab === cat} onClick={() => setTab(cat)}>
          {CATEGORY_LABELS[cat]} {requiredCredits(cat)}학점</button>)}
      </div>
      {list.length === 0 ? <p className="empty">등록된 과목이 없어요.</p> : <>
        <p className="muted">전체 {list.length}과목, {list.reduce((sum, c) => sum + c.credits, 0)}학점</p>
        <div className="table-scroll"><table className="track-courses">
          <thead><tr><th>과목명</th><th>학점</th><th>권장 학년</th>
            <th><Tip text="2024학년도 1학기부터 지금까지 열린 학기예요. 앞으로도 열린다는 보장은 없어요. '-'는 개설 기록이 없는 과목이에요.">개설 학기</Tip></th>
            <th>이수 상태</th></tr></thead>
          <tbody>{list.map(c => <tr key={c.id}>
            <td><strong>{c.name}</strong> <small className="muted">{c.code}</small>
              {c.ruleSourceNote?.includes('상호인정') && <>{' '}
                <Tip text="다른 트랙에서 열지만 이 트랙의 전공으로도 인정하는 과목이에요."><small>상호인정</small></Tip></>}</td>
            <td>{c.credits}</td>
            <td>{c.recommendedYear ? `${c.recommendedYear}학년` : '-'}</td>
            <td>{offeredSummary(c.offeredTerms) ?? '-'}</td>
            <td>{c.myRecord && <span className="course-status">{c.myRecord.gradeLetter ? `이수 ${c.myRecord.gradeLetter}` : '수강 중'}</span>}</td>
          </tr>)}</tbody>
        </table></div>
      </>}
    </section>
    <PopularJobs trackId={track.id} token={token} onUnauthenticated={onUnauthenticated}
      basis="이 트랙을 1트랙이나 2트랙으로 고른" note="함께 고른 다른 트랙의 직무도 섞여 있을 수 있어요." />
    <NewRoadmapDialog profile={profile} trackId={track.id} token={token} onUnauthenticated={onUnauthenticated} />
  </>;
}
