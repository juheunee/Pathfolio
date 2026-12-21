import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getRoadmap } from '../api.js';
import { TERM_LABELS } from '../trackInfo.js';

const visibility = { FRIENDS: '친구 공개', PRIVATE: '비공개', PUBLIC: '전체 공개', ANONYMOUS: '익명 공개' };
const kinds = { COURSE: '교과', EXTRACURRICULAR: '비교과', ACADEMIC_PROGRAM: '학사 프로그램', EXTERNAL: '교외활동' };

export default function RoadmapEditor({ token, onUnauthenticated }) {
  const { id } = useParams();
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getRoadmap(token, id, onUnauthenticated).then(data => {
      if (active) setState({ status: 'ready', data });
    }).catch(error => {
      if (!active || error.status === 401) return;
      const unavailable = error.status === 403 || error.status === 404;
      setState({
        status: 'error',
        message: unavailable ? '로드맵이 없거나 조회 권한이 없습니다.' : error.message,
        retry: !unavailable && error.status !== 400,
      });
    });
    return () => { active = false; };
  }, [id, token, onUnauthenticated, attempt]);

  const roadmap = state.data;
  return <div className="roadmap-detail">
    <PageTitle title={roadmap?.title ?? '로드맵 상세'}>
      <Link to="/roadmaps" className="button secondary">내 로드맵 목록</Link>
    </PageTitle>
    {state.status === 'loading' && <p role="status">로드맵을 불러오는 중입니다.</p>}
    {state.status === 'error' && <section className="panel" role="alert">
      <h2>로드맵을 불러오지 못했습니다</h2>
      <p>{state.message}</p>
      {state.retry && <button className="button secondary" type="button" onClick={() => {
        setState({ status: 'loading' });
        setAttempt(value => value + 1);
      }}>다시 시도</button>}
    </section>}
    {roadmap && <>
      <section className="panel split" aria-label="로드맵 정보">
        <div className="actions">
          <strong>1트랙 · {roadmap.primaryTrack.name}</strong>
          <strong>2트랙 · {roadmap.secondaryTrack.name}</strong>
        </div>
        <div className="actions">
          {roadmap.isRepresentative && <span className="badge">대표 로드맵</span>}
          <span>{visibility[roadmap.visibility] ?? '공개 범위 확인 필요'}</span>
        </div>
      </section>
      <h2>학기별 계획</h2>
      {!roadmap.terms.length && <p>등록된 학기가 없습니다.</p>}
      <div className="term-grid">
        {roadmap.terms.map(term => <section key={term.id} className="panel term">
          <h3>{term.planYear}학년 {TERM_LABELS[term.termCode] ?? term.termCode}</h3>
          <div className="term-items">
            {term.items.length ? <ul className="records">
              {term.items.map(item => <li key={item.id}>
                <div className="actions">
                  <span className="badge">{kinds[item.kind] ?? '기타'}</span>
                  <strong>{item.title}</strong>
                  {item.credits != null && <span>{item.credits}학점</span>}
                  {item.isCompleted && <span>계획 완료</span>}
                </div>
              </li>)}
            </ul> : <p className="empty">등록된 계획이 없습니다.</p>}
          </div>
        </section>)}
      </div>
      <section className="panel">
        <h2>졸업 후 마일스톤</h2>
        {roadmap.milestones.length ? <ul className="records">
          {roadmap.milestones.map(item => <li key={item.id}>
            <strong>졸업 후 {item.yearAfterGraduation}년차 · {item.title}</strong>
            {item.memo && <p>{item.memo}</p>}
          </li>)}
        </ul> : <p className="empty">등록된 마일스톤이 없습니다.</p>}
      </section>
    </>}
  </div>;
}
