import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { createRoadmap, getTrackComparison, getTracks, isRoadmapId } from '../api.js';
import { CATEGORIES, CATEGORY_LABELS, combinationLabel } from '../trackInfo.js';
import PopularJobs from '../components/PopularJobs.jsx';

// S-08 1·2트랙 조합 비교(EXPL-03). 주소의 ?first=&second= 로 고른 트랙을 기억해 새로고침, 공유해도 같은 화면
export default function TrackCompare({ token, onUnauthenticated }) {
  const [params, setParams] = useSearchParams();
  const first = params.get('first') ?? '';
  const second = params.get('second') ?? '';
  const [tracks, setTracks] = useState({ status: 'loading', items: [] });
  const [result, setResult] = useState({ status: 'idle' });
  const [saving, setSaving] = useState({ status: 'idle' });
  const navigate = useNavigate();
  const pending = useRef(false);

  useEffect(() => () => { pending.current = false; }, []);

  useEffect(() => {
    let active = true;
    getTracks(token, onUnauthenticated).then(body => {
      if (active) setTracks({ status: 'ready', items: body.items ?? [] });
    }).catch(error => {
      if (active && error.status !== 401) setTracks({ status: 'error', items: [], message: error.message });
    });
    return () => { active = false; };
  }, [token, onUnauthenticated]);

  useEffect(() => {
    if (!first || !second || first === second) { setResult({ status: 'idle' }); return; }
    let active = true;
    setResult({ status: 'loading' });
    getTrackComparison(token, first, second, onUnauthenticated).then(body => {
      if (active) setResult({ status: 'ready', ...body });
    }).catch(error => {
      if (active && error.status !== 401) setResult({ status: 'error', message: error.message });
    });
    return () => { active = false; };
  }, [token, first, second, onUnauthenticated]);

  const choose = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
    setSaving({ status: 'idle' });
  };

  async function makeRoadmap() {
    if (pending.current) return;
    pending.current = true;
    setSaving({ status: 'saving' });
    try {
      const names = [result.first.track.name, result.second.track.name].map(n => n.replace(/트랙$/, ''));
      const created = await createRoadmap(token, { title: `${names.join(' + ')} 로드맵`, primaryTrackId: first, secondaryTrackId: second }, onUnauthenticated);
      if (!pending.current) return;
      if (!isRoadmapId(created?.id)) throw new Error('생성 결과를 확인할 수 없습니다. 내 로드맵 목록을 확인해 주세요.');
      navigate(`/roadmaps/${created.id}/edit`);
    } catch (error) {
      pending.current = false;
      if (error.status !== 401) setSaving({
        status: 'error',
        message: error.code === 'NETWORK_ERROR'
          ? '연결이 끊겨 생성 여부를 확인할 수 없습니다. 다시 만들기 전에 내 로드맵 목록을 확인해 주세요.'
          : error.message,
      });
    }
  }

  const options = tracks.items;
  const select = (key, value, label, other) => <label className="field">
    <span>{label}</span>
    <select value={value} disabled={saving.status === 'saving'} onChange={e => choose(key, e.target.value)}>
      <option value="">트랙 선택</option>
      {options.map(t => <option key={t.id} value={t.id} disabled={t.id === other}>
        {t.department.collegeName} · {t.name}
      </option>)}
    </select>
  </label>;

  return <>
    <PageTitle title="트랙 조합 비교">
      <Link to="/explore/departments" className="button secondary">학과 둘러보기</Link>
    </PageTitle>
    {tracks.status === 'error' && <p role="alert" className="form-error">트랙 목록을 불러오지 못했습니다. {tracks.message}</p>}
    <section className="panel compare-pickers">
      {select('first', first, '1트랙', second)}
      {select('second', second, '2트랙', first)}
    </section>

    {result.status === 'idle' && <p className="empty">비교할 트랙 두 개를 골라 주세요.</p>}
    {result.status === 'loading' && <p role="status">비교 결과를 불러오는 중입니다.</p>}
    {result.status === 'error' && <p role="alert" className="form-error">{result.message}</p>}
    {result.status === 'ready' && <>
      <div className="actions compare-summary">
        <span className="badge">{combinationLabel(result.sameDepartment, result.sameCollege)}</span>
        {result.firstTrackAllowed === false && <span className="badge amber">1트랙은 입학한 단과대학 트랙에서만 고를 수 있어요. 1·2트랙 순서를 바꿔 보세요.</span>}
        <button type="button" className="button" onClick={makeRoadmap} disabled={saving.status === 'saving' || result.firstTrackAllowed === false}>
          {saving.status === 'saving' ? '만드는 중…' : '이 조합으로 로드맵 만들기'}
        </button>
      </div>
      {saving.status === 'error' && <p role="alert" className="form-error">{saving.message}</p>}
      {[result.first, result.second].some(s => s.track.department.name === '컴퓨터공학부') && <p className="callout">
        컴퓨터공학부 트랙은 23학번부터 <strong>모바일소프트웨어·빅데이터는 컴퓨터프로그래밍(CTE0001)</strong>,{' '}
        <strong>웹공학·디지털콘텐츠·가상현실은 웹프로그래밍기초(CTE0002)</strong>를 B0 이상 받아야 고를 수 있어요(학업이수가이드 37쪽).
      </p>}

      {/* 희망 직무는 긴 과목 목록 아래에 두면 안 보여서 조합 요약 바로 아래로(UI 점검 13번) */}
      <PopularJobs title="이 조합 학생·졸업생이 많이 고른 희망 직무" trackId={result.first.track.id} otherTrackId={result.second.track.id}
        fallbackTracks={[result.first.track, result.second.track]} token={token} onUnauthenticated={onUnauthenticated} />
      <div className="compare-grid">
        {[result.first, result.second].map((side, i) => <section key={side.track.id} className="panel">
          <h2>{i === 0 ? '1트랙' : '2트랙'} · {side.track.name}</h2>
          <p className="muted">{side.track.department.collegeName} · {side.track.department.name}</p>
          {CATEGORIES.map(cat => {
            const need = result.trackRequirements.find(r => r.targetKey === cat)?.requiredValue;
            const group = side.byCategory[cat];
            return <div key={cat} className="compare-category">
              <h3>{CATEGORY_LABELS[cat]} <small className="muted">개설 {group.credits}학점{need != null && ` / 졸업 ${need}학점`}</small></h3>
              {group.courses.length === 0 ? <p className="empty">등록된 과목 없음</p>
                : <ul>{group.courses.map(c => <li key={c.id}>{c.name} <span className="muted">{c.credits}학점</span></li>)}</ul>}
            </div>;
          })}
        </section>)}
      </div>

      <section className="panel">
        <h2>두 트랙에 모두 있는 과목 ({result.sharedCourses.length})</h2>
        {result.sharedCourses.length === 0 ? <p className="empty">겹치는 과목이 없습니다.</p> : <>
          <p>한 과목은 <strong>두 트랙 중 한 곳에만</strong> 인정되고 졸업 학점에도 한 번만 들어가요.</p>
          <ul className="chips">{result.sharedCourses.map(c => <li key={c.id} className="badge">{c.name}</li>)}</ul>
        </>}
        <p className="sample-notice">트랙당 졸업 학점: {result.trackRequirements.find(r => r.targetKey === 'TOTAL')?.requiredValue ?? '-'}학점 · 학교 공식 판정이 아니라 참고용입니다.</p>
      </section>
    </>}
  </>;
}
