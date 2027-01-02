import React, { useEffect, useRef, useState } from 'react';
import Tip from '../components/Tip.jsx';
import { GENERAL_ELECTIVE_HELP, WITH_PLAN_HELP } from '../terms.js';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getMyRoadmaps, getTracks } from '../api.js';
import { CATEGORY_LABELS } from '../trackInfo.js';
import { eligibilityText, trackChangeSummary, groupByDepartment, sameCombination, simulateTrackChange, trackChangeError } from '../trackChangeApi.js';
import './trackChange.css';

// S-22 트랙 변경 시뮬레이션(EXPL-04). 지금 실제 1·2트랙을 바꾸면 무엇이 달라지는지 계산만 하고 저장하지 않는다
// 근거: 학업이수가이드 38쪽(3~7학기 변경, 빠지는 트랙의 전공학점은 일반선택으로 전환)

function TrackSelect({ label, value, onChange, groups }) {
  return <label>{label}
    <select value={value} onChange={e => onChange(e.target.value)} required>
      <option value="">트랙 선택</option>
      {groups.map(g => <optgroup key={g.name} label={g.label}>
        {g.items.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </optgroup>)}
    </select>
  </label>;
}

function Change({ label, before, after, unit = '학점' }) {
  return <div><h3>{label}</h3><p>{before}{unit} → <b>{after}{unit}</b></p></div>;
}

function Result({ data }) {
  const { convertedCredits, convertedToGeneralElective: converted, totalCredits, majorCredits, generalElective,
    newTrackStatus, eligibleWithPlan, missingCourses, currentTracks, newTracks, remainingTerms, roadmapId, basis, notice } = data;
  const withPlan = roadmapId != null;
  const pick = v => (withPlan ? v.withPlan : v.actual);
  return <>
    <section className="panel" aria-live="polite">
      <h2>{currentTracks.map(t => t.name).join(' + ')} → {newTracks.map(t => t.name).join(' + ')}</h2>
      <p className="tc-summary">{trackChangeSummary(data)}</p>
      <p className="tc-basis">{withPlan ? '고른 로드맵의 계획 과목까지 넣은 값' : '확정 성적과 수강 중 과목만 넣은 값'}
        {' · '}8학기까지 남은 정규학기 {remainingTerms}학기</p>
      <div className="metrics tc-metrics">
        <div><h3><Tip text={GENERAL_ELECTIVE_HELP}>일반선택</Tip>으로 바뀌는 학점</h3><p><b>{convertedCredits}학점</b></p><small>빠지는 트랙에서 인정받던 전공 학점</small></div>
        <Change label="전공 학점" before={pick(majorCredits.before)} after={pick(majorCredits.after)} />
        <Change label="일반선택" before={pick(generalElective.before)} after={pick(generalElective.after)} />
        <div><h3>총 취득 학점</h3><p>{totalCredits.actual}학점</p><small>트랙을 바꿔도 그대로</small></div>
      </div>
      {basis && <p>졸업 요건(계획 반영) <b>{eligibilityText(eligibleWithPlan.before)}</b> → <b>{eligibilityText(eligibleWithPlan.after)}</b></p>}
    </section>

    <section className="panel">
      <h2>바꾼 조합의 트랙별 학점</h2>
      <div className="tc-scroll"><table className="tc-table" aria-label="바꾼 조합의 트랙별 학점">
        <thead><tr>{['트랙', '구분', '필요', '현재', withPlan ? '계획 반영' : null, '부족'].filter(Boolean).map(h => <th key={h}>{h === '계획 반영' ? <Tip text={WITH_PLAN_HELP}>{h}</Tip> : h}</th>)}</tr></thead>
        <tbody>{newTrackStatus.flatMap(t => [
          <tr key={t.trackId} className="tc-total">
            <th scope="row">{t.name} {t.isNew && <span className="badge amber">새 트랙</span>}</th><td>합계</td>
            <td>{t.required ?? '—'}</td><td>{t.actual}</td>{withPlan && <td>{t.withPlan}</td>}<td>{t.shortBy ?? '—'}</td>
          </tr>,
          ...t.byCategory.map(c => <tr key={t.trackId + c.category}>
            <th scope="row" /><td>{CATEGORY_LABELS[c.category] ?? c.label}</td>
            <td>{c.required ?? '—'}{c.exemption && <small className="grad-exempt" title={c.exemption}> 같은 전공기초 예외</small>}</td><td>{c.actual}</td>{withPlan && <td>{c.withPlan}</td>}<td>{c.shortBy ?? '—'}</td>
          </tr>),
        ])}</tbody>
      </table></div>
    </section>

    {converted.length > 0 && <section className="panel">
      <h2>일반선택으로 바뀌는 과목</h2>
      <p>학교의 재인정 규칙을 확인하기 전이라, 새 트랙에서도 인정되는 과목이어도 다시 배정하지 않고 보수적으로 계산했어요.</p>
      <ul className="records">{converted.map(c => <li key={c.code}>
        <strong>{c.name}</strong><span>{c.code} · {c.credits}학점 · {currentTracks.find(t => t.trackId === c.fromTrackId)?.name ?? '이전 트랙'}에서 인정</span>
      </li>)}</ul>
    </section>}

    {missingCourses.length > 0 && <section className="panel">
      <h2>새 조합에서 아직 넣지 않은 전공필수</h2>
      <ul className="records">{missingCourses.map(c => <li key={c.trackId + c.courseId}>
        <strong>{c.name} {c.isIppOnly && <small className="badge amber">IPP 참여 학생용</small>}</strong>
        <span>{c.trackName} · {c.code} · {c.credits}학점{c.recommendedYear ? ` · ${c.recommendedYear}학년 권장` : ''}
          {' '}<Link to={'/courses?query=' + encodeURIComponent(c.code)}>검색 ↗</Link></span>
      </li>)}</ul>
    </section>}

    <p className="tc-notice"><small>{notice}</small></p>
  </>;
}

export default function TrackChange({ profile, token, onUnauthenticated }) {
  const auth = { token, onUnauthenticated };
  const current = { primary: profile.actualPrimaryTrack?.id, secondary: profile.actualSecondaryTrack?.id };
  const [tracks, setTracks] = useState(null);
  const [maps, setMaps] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ primaryId: current.primary ?? '', secondaryId: current.secondary ?? '', roadmapId: '' });
  const [state, setState] = useState({ status: 'idle' });
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([getTracks(token, onUnauthenticated), getMyRoadmaps(token, onUnauthenticated)]).then(([t, m]) => {
      if (!active) return;
      setTracks(t.items ?? []);
      setMaps(m.items ?? []);
    }).catch(error => { if (active && error.status !== 401) setLoadError(error.message); });
    return () => { active = false; request.current?.abort(); };
  }, [token, onUnauthenticated]);

  const set = key => value => { setForm(f => ({ ...f, [key]: value })); setState({ status: 'idle' }); };
  const same = form.primaryId && form.primaryId === form.secondaryId;
  const unchanged = sameCombination(current, form.primaryId, form.secondaryId);
  const ready = form.primaryId && form.secondaryId && !same && !unchanged;

  const submit = e => {
    e.preventDefault();
    if (!ready) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'loading' });
    simulateTrackChange(auth, form, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ status: 'ready', data });
    }).catch(error => {
      if (!controller.signal.aborted && error.status !== 401) setState({ status: 'error', message: trackChangeError(error) });
    });
  };

  return <div className="track-change">
    <PageTitle title="트랙 변경 시뮬레이션" />
    <p className="callout">지금 트랙을 바꾸면 어떤 학점이 일반선택으로 바뀌고, 새 조합에서 얼마나 더 들어야 하는지 계산해요.
      실제 트랙과 이수 기록은 바뀌지 않고 결과도 저장하지 않아요. 트랙 변경은 3~7학기 재학생만 신청할 수 있어요(학업이수가이드 기준).</p>
    {!current.primary || !current.secondary
      ? <p className="panel" role="status">학적에 지금 1·2트랙 정보가 없어 계산할 수 없어요.</p>
      : <form className="panel tc-form" onSubmit={submit}>
        <p>지금 조합 <b>{profile.actualPrimaryTrack.name}</b> + <b>{profile.actualSecondaryTrack.name}</b></p>
        {loadError && <p role="alert" className="form-error">트랙 목록을 불러오지 못했어요 · {loadError}</p>}
        {!tracks && !loadError && <p role="status">트랙 목록 불러오는 중…</p>}
        {tracks && <>
          <div className="tc-fields">
            <TrackSelect label="바꿀 1트랙" value={form.primaryId} onChange={set('primaryId')} groups={groupByDepartment(tracks)} />
            <TrackSelect label="바꿀 2트랙" value={form.secondaryId} onChange={set('secondaryId')} groups={groupByDepartment(tracks)} />
            <label>계획 과목 함께 보기
              <select value={form.roadmapId} onChange={e => set('roadmapId')(e.target.value)}>
                <option value="">로드맵 없이 (확정 성적만)</option>
                {maps.map(m => <option key={m.id} value={m.id}>{m.title}{m.isRepresentative ? ' · 대표' : ''}</option>)}
              </select>
            </label>
          </div>
          {same && <p role="alert" className="form-error">1트랙과 2트랙은 서로 달라야 해요.</p>}
          {unchanged && !same && <p role="status">지금과 같은 조합이에요. 바꿀 트랙을 골라 주세요.</p>}
          <button className="button" disabled={!ready || state.status === 'loading'}>
            {state.status === 'loading' ? '계산 중…' : '계산하기'}</button>
        </>}
      </form>}
    {state.status === 'error' && <p role="alert" className="panel form-error">{state.message}</p>}
    {state.status === 'ready' && <Result data={state.data} />}
  </div>;
}
