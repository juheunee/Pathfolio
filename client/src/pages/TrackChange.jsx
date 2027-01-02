import React, { useEffect, useRef, useState } from 'react';
import Tip from '../components/Tip.jsx';
import { GENERAL_ELECTIVE_HELP, WITH_PLAN_HELP } from '../terms.js';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getMyRoadmaps, getTracks } from '../api.js';
import { CATEGORY_LABELS } from '../trackInfo.js';
import { eligibilityText, trackChangeBlock, trackChangeSummary, groupByDepartment, sameCombination, simulateTrackChange, trackChangeError } from '../trackChangeApi.js';
import './trackChange.css';

// S-22 트랙 변경 시뮬레이션(EXPL-04). 지금 실제 1·2트랙을 바꾸면 무엇이 달라지는지 계산만 하고 저장하지 않는다
// 근거: 학업이수가이드 38쪽(3~7학기 변경, 빠지는 트랙의 전공학점은 일반선택으로 전환)

function TrackSelect({ label, value, onChange, groups }) {
  return <label className="field">{label}
    <select value={value} onChange={e => onChange(e.target.value)} required>
      <option value="">트랙 선택</option>
      {groups.map(g => <optgroup key={g.name} label={g.label}>
        {g.items.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </optgroup>)}
    </select>
  </label>;
}

function Result({ data }) {
  const { convertedToGeneralElective: converted, totalCredits, majorCredits, generalElective,
    newTrackStatus, eligibleWithPlan, missingCourses, currentTracks, roadmapId, basis, notice } = data;
  const withPlan = roadmapId != null;
  const pick = v => (withPlan ? v.withPlan : v.actual) + '학점';
  const total = (withPlan ? totalCredits.withPlan : totalCredits.actual) + '학점';
  const changes = [
    ['전공 학점', pick(majorCredits.before), pick(majorCredits.after)],
    [<Tip text={GENERAL_ELECTIVE_HELP}>일반선택 학점</Tip>, pick(generalElective.before), pick(generalElective.after)],
    ['총 취득 학점', total, total],
    // 계획 없이 계산하면 재학생은 늘 부족으로 나와 로드맵을 고른 경우에만 표시
    ...(basis && withPlan ? [['졸업 요건', eligibilityText(eligibleWithPlan.before), eligibilityText(eligibleWithPlan.after)]] : []),
  ];
  return <>
    <section className="panel" aria-live="polite">
      <h2>바꾸면 달라지는 점</h2>
      <p>{trackChangeSummary(data)}</p>
      <div className="table-scroll"><table className="tc-before-after">
        <thead><tr><th><span className="sr-only">항목</span></th><th>지금</th><th>바꾼 뒤</th></tr></thead>
        <tbody>{changes.map(([label, before, after], i) => <tr key={i}>
          <th scope="row">{label}</th><td>{before}</td><td>{before === after ? after : <b>{after}</b>}</td></tr>)}</tbody>
      </table></div>
      {!basis && <p>{notice}</p>}
    </section>

    <section className="panel">
      <h2>바꾼 뒤 트랙별 학점</h2>
      <div className="table-scroll"><table className={withPlan ? 'tc-table with-plan' : 'tc-table'}>
        <thead><tr><th>트랙</th><th>이수 구분</th><th>필요</th><th>현재</th>
          {withPlan && <th><Tip text={WITH_PLAN_HELP}>계획 반영</Tip></th>}<th>부족</th></tr></thead>
        {newTrackStatus.map(t => <tbody key={t.trackId}>
          {t.byCategory.map((c, i) => <tr key={c.category}>
            {i === 0 && <th scope="rowgroup" rowSpan={t.byCategory.length + 1}>{t.name} {t.isNew && <span className="badge">새 트랙</span>}</th>}
            <td>{CATEGORY_LABELS[c.category] ?? c.label}</td>
            <td>{c.required ?? '-'}{c.exemption && <small className="grad-exempt" title={c.exemption}> 같은 전공기초 예외</small>}</td>
            <td>{c.actual}</td>{withPlan && <td>{c.withPlan}</td>}<td>{c.shortBy ?? '-'}</td>
          </tr>)}
          <tr className="tc-total"><th scope="row">합계</th>
            <td>{t.required ?? '-'}</td><td>{t.actual}</td>{withPlan && <td>{t.withPlan}</td>}<td>{t.shortBy ?? '-'}</td></tr>
        </tbody>)}
      </table></div>
    </section>

    {converted.length > 0 && <section className="panel">
      <h2><Tip text="새 트랙에서도 전공으로 인정되는 과목이 있을 수 있어요. 학교 규정을 확인하기 전이라 모두 일반선택으로 계산했어요.">일반선택으로 바뀌는 과목</Tip> {converted.length}개</h2>
      <div className="table-scroll"><table>
        <thead><tr><th>과목명</th><th>학점</th><th>지금 인정 트랙</th></tr></thead>
        <tbody>{converted.map(c => <tr key={c.code}>
          <td><strong>{c.name}</strong> <small className="muted">{c.code}</small></td><td>{c.credits}</td>
          <td>{currentTracks.find(t => t.trackId === c.fromTrackId)?.name ?? '-'}</td></tr>)}</tbody>
      </table></div>
    </section>}

    {missingCourses.length > 0 && <section className="panel">
      <h2>{withPlan ? '아직 듣거나 계획하지 않은 전공필수' : '아직 듣지 않은 전공필수'} {missingCourses.length}개</h2>
      <div className="table-scroll"><table>
        <thead><tr><th>과목명</th><th>학점</th><th>트랙</th><th>권장 학년</th></tr></thead>
        <tbody>{missingCourses.map(c => <tr key={c.trackId + c.courseId}>
          <td><Link to={'/courses?query=' + encodeURIComponent(c.code)}>{c.name}</Link> <small className="muted">{c.code}</small>
            {c.isIppOnly && <> <span className="badge">IPP 참여 학생용</span></>}</td>
          <td>{c.credits}</td><td>{c.trackName}</td><td>{c.recommendedYear ? c.recommendedYear + '학년' : '-'}</td></tr>)}</tbody>
      </table></div>
    </section>}
  </>;
}

export default function TrackChange({ profile, token, onUnauthenticated }) {
  const auth = { token, onUnauthenticated };
  const current = { primary: profile.actualPrimaryTrack?.id, secondary: profile.actualSecondaryTrack?.id };
  const [tracks, setTracks] = useState(null);
  const [maps, setMaps] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [attempt, retry] = useState(0);
  const blocked = trackChangeBlock(profile);
  const [form, setForm] = useState({ primaryId: current.primary ?? '', secondaryId: current.secondary ?? '', roadmapId: '' });
  const [state, setState] = useState({ status: 'idle' });
  const request = useRef(null);

  useEffect(() => {
    if (blocked) return;
    let active = true;
    setLoadError('');
    Promise.all([getTracks(token, onUnauthenticated), getMyRoadmaps(token, onUnauthenticated)]).then(([t, m]) => {
      if (!active) return;
      setTracks(t.items ?? []);
      setMaps(m.items ?? []);
    }).catch(error => { if (active && error.status !== 401) setLoadError(error.message); });
    return () => { active = false; request.current?.abort(); };
  }, [token, onUnauthenticated, attempt, blocked]);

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

  if (blocked) return <>
    <PageTitle title="트랙 변경 시뮬레이션" />
    <section className="panel empty-maps">
      <p>{blocked}</p>
      {!current.primary && <Link className="button" to="/recommend">트랙 추천</Link>}
    </section>
  </>;
  return <div className="track-change">
    <PageTitle title="트랙 변경 시뮬레이션" />
    <p>트랙을 바꾸면 학점이 어떻게 달라지는지 미리 계산해요. 실제 트랙은 바뀌지 않아요.</p>
    <form className="panel tc-form" onSubmit={submit}>
      <p>지금 내 트랙: <b>{profile.actualPrimaryTrack.name}</b>, <b>{profile.actualSecondaryTrack.name}</b></p>
      {loadError && <p role="alert">{loadError}{' '}
        <button type="button" className="button secondary" onClick={() => retry(n => n + 1)}>다시 시도</button></p>}
      {!tracks && !loadError && <p role="status">불러오는 중이에요.</p>}
      {tracks && <>
        <div className="tc-fields">
          <TrackSelect label="바꿀 1트랙" value={form.primaryId} onChange={set('primaryId')} groups={groupByDepartment(tracks)} />
          <TrackSelect label="바꿀 2트랙" value={form.secondaryId} onChange={set('secondaryId')} groups={groupByDepartment(tracks)} />
          <div className="field"><Tip text="로드맵을 고르면 아직 듣지 않은 계획 과목까지 넣어 계산해요.">함께 계산할 로드맵</Tip>
            <select aria-label="함께 계산할 로드맵" value={form.roadmapId} onChange={e => set('roadmapId')(e.target.value)}>
              <option value="">선택 안 함</option>
              {maps.map(m => <option key={m.id} value={m.id}>{m.title}{m.isRepresentative ? '(대표)' : ''}</option>)}
            </select>
          </div>
        </div>
        {same && <p role="alert" className="form-error">1트랙과 2트랙은 서로 달라야 해요.</p>}
        <div className="actions">
          {unchanged && !same && <span className="muted">바꿀 트랙을 골라 주세요.</span>}
          <button className="button" disabled={!ready || state.status === 'loading'}>{state.status === 'loading' ? '계산 중…' : '계산하기'}</button>
        </div>
      </>}
    </form>
    {state.status === 'error' && <p role="alert" className="form-error">{state.message}</p>}
    {state.status === 'ready' && <Result data={state.data} />}
  </div>;
}
