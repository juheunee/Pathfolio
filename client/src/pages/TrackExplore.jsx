import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getDepartments, getTracks } from '../api.js';
import { RENAMED_2027 } from '../trackInfo.js';

// S-06 학과 둘러보기(EXPL-01): 단과대학 > 학부 > 트랙 카드. 많이 듣는 과목, 인기 직무는 가상 학생 데이터가 생기면 추가
export default function TrackExplore({ token, onUnauthenticated }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getDepartments(token, onUnauthenticated), getTracks(token, onUnauthenticated)]).then(([deps, tracks]) => {
      if (!active) return;
      if (!Array.isArray(deps?.items) || !Array.isArray(tracks?.items)) throw new Error('트랙 목록 응답 형식을 확인해야 합니다.');
      setState({ status: 'ready', departments: deps.items, tracks: tracks.items });
    }).catch(error => {
      if (active && error.status !== 401) setState({ status: 'error', message: error.message });
    });
    return () => { active = false; };
  }, [token, onUnauthenticated, attempt]);

  const colleges = state.status === 'ready'
    ? [...new Set(state.departments.map(d => d.collegeName))].map(college => ({
      college,
      departments: state.departments.filter(d => d.collegeName === college).map(d => ({
        ...d, tracks: state.tracks.filter(t => t.department.id === d.id),
      })),
    }))
    : [];

  return <>
    <PageTitle title="학과 둘러보기">
      <Link to="/recommend" className="button">나에게 맞는 트랙 찾기</Link>
      <Link to="/tracks/compare" className="button secondary">트랙 조합 비교</Link>
    </PageTitle>
    <p className="callout">트랙은 2학년 진학 때 2개를 고릅니다. <strong>1트랙은 입학한 단과대학의 트랙</strong>에서, 2트랙은 대학 전체에서 고를 수 있어요(상상력인재학부는 둘 다 자유). 트랙 카드를 눌러 과목 구성을 확인해 보세요.</p>
    {state.status === 'loading' && <p role="status">트랙 목록을 불러오는 중입니다.</p>}
    {state.status === 'error' && <section className="panel" role="alert">
      <h2>트랙 목록을 불러오지 못했습니다</h2>
      <p>{state.message}</p>
      <button type="button" className="button secondary" onClick={() => { setState({ status: 'loading' }); setAttempt(v => v + 1); }}>다시 시도</button>
    </section>}
    {colleges.map(({ college, departments }) => <section key={college} className="college">
      <h2>{college} {RENAMED_2027[college] && <small className="muted">→ {RENAMED_2027[college]}</small>}</h2>
      {departments.map(d => <div key={d.id} className="department">
        <h3>{d.name} {RENAMED_2027[d.name] && <small className="muted">→ {RENAMED_2027[d.name]}</small>}</h3>
        <ul className="track-grid">
          {d.tracks.map(t => <li key={t.id}>
            <Link to={`/tracks/${t.id}`} className="track-card panel">
              <strong>{t.name}</strong>
              {RENAMED_2027[t.name] && <span className="badge amber">2027 명칭: {RENAMED_2027[t.name]}</span>}
              <span className="muted">{t.educationGoal ?? '교육목표 안내 준비 중'}</span>
              {t.isSample && <span className="badge">시연용 데이터</span>}
            </Link>
          </li>)}
        </ul>
      </div>)}
    </section>)}
  </>;
}
