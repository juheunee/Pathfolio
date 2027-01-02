import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getTrackCourses } from '../api.js';
import PopularJobs from '../components/PopularJobs.jsx';
import Tip from '../components/Tip.jsx';
import { CATEGORIES, CATEGORY_LABELS, RENAMED_2027, offeredText } from '../trackInfo.js';
import { TRACK_REQUIREMENT, listedCreditsHelp, requirementTotal } from '../trackRequirement.js';

// S-07 트랙 분석(EXPL-02): 전공기초·전공필수·전공선택 탭별 과목과 내 이수 여부
export default function TrackDetail({ token, onUnauthenticated }) {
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

  if (state.status === 'loading') return <p role="status">트랙 정보를 불러오는 중입니다.</p>;
  if (state.status === 'error') return <section className="panel" role="alert">
    <h1 tabIndex={-1}>{state.notFound ? '트랙을 찾을 수 없습니다' : '트랙 정보를 불러오지 못했습니다'}</h1>
    <p>{state.message}</p>
    <div className="actions">
      <Link to="/explore/departments" className="button secondary">학과 둘러보기로</Link>
      {!state.notFound && <button type="button" className="button" onClick={() => setAttempt(v => v + 1)}>다시 시도</button>}
    </div>
  </section>;

  const { track, catalogYear, items } = state;
  const list = items.filter(c => c.recognitionCategory === tab);
  const credits = cat => items.filter(c => c.recognitionCategory === cat).reduce((s, c) => s + c.credits, 0);

  return <>
    <PageTitle title={track.name}>
      <Link to={`/tracks/compare?first=${track.id}`} className="button secondary">다른 트랙과 비교</Link>
    </PageTitle>
    <p className="muted">{track.department.collegeName} · {track.department.name}
      {catalogYear && ` · ${catalogYear}학년도 교육과정`}</p>
    {RENAMED_2027[track.name] && <p className="badge amber">2027 명칭: {RENAMED_2027[track.name]}</p>}
    <RequirementBar tab={tab} onSelect={setTab} />

    <div className="view-controls" role="group" aria-label="이수 구분">
      {CATEGORIES.map(cat => <Tip key={cat} text={listedCreditsHelp(cat)}>
        <button type="button" aria-pressed={tab === cat} onClick={() => setTab(cat)}>
          {CATEGORY_LABELS[cat]} ({items.filter(c => c.recognitionCategory === cat).length}과목 · {credits(cat)}학점)
        </button>
      </Tip>)}
    </div>
    <section className="panel">
      {list.length === 0 ? <p className="empty">이 구분에 등록된 과목이 없습니다.</p> : <div className="table-scroll"><table>
        <thead><tr><th>과목</th><th>학점</th><th>권장 학년</th><th>개설</th><th>내 이수</th></tr></thead>
        <tbody>{list.map(c => <tr key={c.id}>
          <td><strong>{c.name}</strong> <span className="muted">{c.code}</span>
            {c.ruleSourceNote?.includes('상호인정') && <span className="badge"> 상호인정</span>}</td>
          <td>{c.credits}</td>
          <td>{c.recommendedYear ? `${c.recommendedYear}학년` : '-'}</td>
          <td>{offeredText(c.offeredTerms)}</td>
          <td>{c.myRecord ? (c.myRecord.gradeLetter
            ? <span className="badge">이수 {c.myRecord.gradeLetter}</span>
            : <span className="badge amber">수강 중</span>) : '-'}</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="sample-notice">과목 목록: 2026학년도 1·2학기 수강신청 책자 · 개설 기록: 2024-1~2026-2학기 수강신청 책자</p>
    </section>
    <section className="panel track-next">
      <div>
        <h2>이 트랙으로 로드맵 만들기</h2>
        <p className="muted">로드맵은 1트랙과 2트랙을 함께 정해서 만들어요. 함께 들을 트랙을 고르면 바로 만들 수 있어요.</p>
      </div>
      <Link to={`/tracks/compare?first=${track.id}`} className="button">2트랙 고르고 로드맵 만들기</Link>
    </section>
    <PopularJobs title="이 트랙을 고른 학생·졸업생이 많이 고른 희망 직무" trackId={track.id}
      note={`${track.name}을 1트랙이나 2트랙으로 고른 로드맵을 모두 세서, 함께 고른 다른 트랙의 직무도 섞여 있을 수 있어요.`}
      token={token} onUnauthenticated={onUnauthenticated} />
  </>;
}

// 트랙 졸업 기준(39학점)을 구분별 막대로 보여 준다. 막대를 누르면 그 구분의 과목 목록으로 바뀐다
function RequirementBar({ tab, onSelect }) {
  const total = requirementTotal();
  return <section className="req-bar" aria-label={`이 트랙 졸업 기준 ${total}학점`}>
    <p><strong>졸업하려면 이 트랙에서 {total}학점</strong> <span className="muted">24학번 이후 융합전공Ⅰ 기준</span></p>
    <div className="req-bar-track">
      {TRACK_REQUIREMENT.map(r => <button key={r.category} type="button" className={`req-seg ${r.category}`}
        style={{ flexGrow: r.credits }} aria-pressed={tab === r.category} onClick={() => onSelect(r.category)}
        title={`${CATEGORY_LABELS[r.category]} ${r.credits}학점`}>
        <span>{CATEGORY_LABELS[r.category]}</span> <b>{r.credits}</b>
      </button>)}
    </div>
  </section>;
}
