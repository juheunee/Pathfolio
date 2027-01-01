import React, { useEffect, useMemo, useRef, useState } from 'react';
import Tip from '../components/Tip.jsx';
import { GPA_CREDITS_HELP, RETAKE_LIMIT_HELP } from '../terms.js';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { getMyRoadmaps, getRoadmap } from '../api.js';
import { canAdd, coursePlacement } from '../courseApi.js';
import { buildBoard } from '../roadmapBoard.js';
import { CATEGORY_LABELS, TERM_LABELS } from '../trackInfo.js';
import { changeText, getRetakeOptions, gpaText, retakeRequest, simulateRetakes } from '../retakeApi.js';

// S-27 재수강 시뮬레이션(RESULT-03). 공식 이수 기록 기준이라 로드맵과 상관없이 학생마다 하나
// 예상 성적으로 계산만 하고 성적은 바꾸지 않는다. 재수강 과목은 고른 로드맵의 학기에 재수강 카드로 넣을 수 있다

const termText = (year, code) => `${year}년 ${TERM_LABELS[code] ?? code}`;

function Summary({ current, limit }) {
  return <section className="metrics">
    <div className="panel"><h2>지금 평점</h2><p>{gpaText(current.gpa)}</p><small><Tip text={GPA_CREDITS_HELP}>평점 계산 학점</Tip> {current.gpaCredits}</small></div>
    <div className="panel"><h2>취득 학점</h2><p>{current.earnedCredits}</p><small>P 과목 포함, F 제외</small></div>
    <div className="panel"><h2><Tip text={RETAKE_LIMIT_HELP}>재수강 한도</Tip></h2><p>{limit.used} / {limit.total}</p>
      <small>{limit.perTerm == null ? '4학년은 학기 제한 없음' : `정규학기 한 학기 ${limit.perTerm}학점까지`} · F 과목·계절학기 재수강은 한도 밖</small></div>
  </section>;
}

function Result({ state, reset }) {
  if (state.status === 'idle') return <p className="callout">과목별 예상 성적을 고르면 바뀌는 평점과 취득 학점을 계산합니다.</p>;
  if (state.status === 'loading') return <p role="status">계산 중…</p>;
  if (state.status === 'error') return <p role="alert" className="form-error">{state.message}</p>;
  const { before, after, gpaChange, items, retakeLimit, warnings, notice } = state.data;
  const credits = after.earnedCredits - before.earnedCredits;
  return <section className="panel" aria-live="polite">
    <div className="split"><h2>예상 결과</h2><button type="button" className="button secondary" onClick={reset}>선택 초기화</button></div>
    <div className="metrics">
      <div><h3>평점</h3><p>{gpaText(before.gpa)} → {gpaText(after.gpa)}</p><small>{changeText(gpaChange)}</small></div>
      <div><h3>취득 학점</h3><p>{before.earnedCredits} → {after.earnedCredits}</p><small>{changeText(credits, 0)}학점</small></div>
      <div><h3>재수강 한도</h3><p>{retakeLimit.used + retakeLimit.selected} / {retakeLimit.total}</p>
        <small>이번에 고른 {retakeLimit.selected}학점 포함</small></div>
    </div>
    <ul className="records">{items.map(i => <li key={i.courseId}>
      <strong>{i.name}</strong>
      <span>{i.gradeLetter} → {i.expectedGrade} · 취득 학점 {changeText(i.earnedCreditsChange, 0)}
        {i.earnedCreditsChange === 0 && ' (이미 취득한 과목이라 그대로)'}</span>
    </li>)}</ul>
    {warnings.map(w => <p className="callout" role="alert" key={w.code}>주의 · {w.message}</p>)}
    <small>{notice}</small>
  </section>;
}

// 재수강 과목을 로드맵 학기에 재수강 카드로 넣기. 대상 로드맵 기본값은 대표 로드맵
function AddToRoadmap({ auth, course, close }) {
  const [maps, setMaps] = useState(null);
  const [roadmapId, setRoadmap] = useState('');
  const [roadmap, setDetail] = useState(null);
  const [termId, setTerm] = useState('');
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const heading = useRef(null);

  // 패널이 표 아래에 열리므로 보이도록 옮기고 제목에 초점
  useEffect(() => {
    heading.current?.scrollIntoView({ block: 'nearest' });
    heading.current?.focus();
  }, []);

  useEffect(() => {
    let active = true;
    getMyRoadmaps(auth.token, auth.onUnauthenticated).then(data => {
      if (!active) return;
      setMaps(data.items);
      setRoadmap((data.items.find(m => m.isRepresentative) ?? data.items[0])?.id ?? '');
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [auth]);

  useEffect(() => {
    let active = true;
    setDetail(null); setTerm(''); setCheck(null);
    if (!roadmapId) return undefined;
    getRoadmap(auth.token, roadmapId, auth.onUnauthenticated)
      .then(data => { if (active) setDetail(data); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [auth, roadmapId]);

  const placement = useMemo(() => ({ courseId: course.courseId, termId, isRetake: true }), [course.courseId, termId]);
  useEffect(() => {
    let active = true;
    setCheck(null);
    if (!termId) return undefined;
    Promise.resolve().then(() => coursePlacement(auth, roadmapId, placement))
      .then(data => { if (active) setCheck(data); })
      .catch(e => { if (active) setCheck({ error: e.message }); });
    return () => { active = false; };
  }, [auth, roadmapId, placement, termId]);

  const terms = roadmap ? buildBoard(roadmap.terms).years
    .flatMap(y => y.columns.flat().map(s => s.term)).filter(t => t && !t.incomplete) : [];

  async function save() {
    if (lock.current || !canAdd(check)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await coursePlacement(auth, roadmapId, placement, true);
      setSaved(true);
    } catch (e) {
      lock.current = false;
      setError(e.details?.blockingIssues?.map(i => i.message).join(' ') || e.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" aria-labelledby="retake-add">
    <div className="split">
      <h2 id="retake-add" ref={heading} tabIndex={-1}>{course.name} 로드맵에 넣기</h2>
      <button type="button" className="close" aria-label="닫기" disabled={busy} onClick={close}>×</button>
    </div>
    {saved ? <p role="status">재수강 카드를 추가했습니다. <Link to={`/roadmaps/${roadmapId}/edit`}>로드맵에서 확인 →</Link></p> : <>
      {maps?.length === 0 && <p>먼저 <Link to="/roadmaps">로드맵을 만들어 주세요</Link>.</p>}
      <div className="course-fields">
        <label className="field">대상 로드맵<select value={roadmapId} disabled={busy || !maps?.length} onChange={e => setRoadmap(e.target.value)}>
          {maps?.map(m => <option key={m.id} value={m.id}>{m.title}{m.isRepresentative ? ' (대표)' : ''}</option>)}
        </select></label>
        <label className="field">대상 학기<select value={termId} disabled={busy || !terms.length} onChange={e => setTerm(e.target.value)}>
          <option value="">학기 선택</option>
          {terms.map(t => <option key={t.id} value={t.id}>{t.planYear}학년 {TERM_LABELS[t.termCode]}</option>)}
        </select></label>
      </div>
      {termId && (!check ? <p role="status">배치 확인 중…</p> : check.error ? <p role="alert">{check.error}</p> : <>
        {check.blockingIssues.map(i => <p className="form-error" role="alert" key={i.code}>{i.message}</p>)}
        {check.warnings.map((w, n) => <p className="callout" key={w.code + n}>주의 · {w.message}</p>)}
        {canAdd(check) && <p role="status">넣을 수 있음 · 추가 후 이 학기 계획 {check.plannedCredits}학점</p>}
      </>)}
      {error && <p role="alert" className="form-error">{error}</p>}
      <button type="button" className="button" disabled={busy || !canAdd(check)} onClick={save}>
        {busy ? '추가 중…' : check?.warnings?.length ? '주의 확인 후 재수강 카드 추가' : '재수강 카드 추가'}
      </button>
    </>}
  </section>;
}

export default function Retake({ token, onUnauthenticated }) {
  const auth = useMemo(() => ({ token, onUnauthenticated }), [token, onUnauthenticated]);
  const [options, setOptions] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState({});
  const [result, setResult] = useState({ status: 'idle' });
  const [adding, setAdding] = useState(null);

  useEffect(() => {
    let active = true;
    setOptions({ status: 'loading' });
    getRetakeOptions(auth).then(data => {
      if (!active) return;
      if (!Array.isArray(data?.items) || !data.current || !data.retakeLimit) throw new Error('재수강 정보 응답을 확인할 수 없습니다.');
      setOptions({ status: 'ready', data });
    }).catch(e => { if (active && e.status !== 401) setOptions({ status: 'error', message: e.message }); });
    return () => { active = false; };
  }, [auth, attempt]);

  const items = useMemo(() => options.data?.items ?? [], [options.data]);
  const retakes = useMemo(() => retakeRequest(items, selection), [items, selection]);
  const request = JSON.stringify(retakes); // 같은 선택이면 다시 계산하지 않도록 내용으로 비교

  // 예상 성적을 바꿀 때마다 다시 계산. 빠르게 여러 개를 바꿔도 마지막 선택만 반영
  useEffect(() => {
    const list = JSON.parse(request);
    if (!list.length) { setResult({ status: 'idle' }); return undefined; }
    const controller = new AbortController();
    setResult({ status: 'loading' });
    const timer = setTimeout(() => {
      simulateRetakes(auth, list, controller.signal)
        .then(data => { if (!controller.signal.aborted) setResult({ status: 'ready', data }); })
        .catch(e => { if (!controller.signal.aborted && e.status !== 401) setResult({ status: 'error', message: e.message }); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [auth, request]);

  return <>
    <PageTitle title="재수강 시뮬레이션" />
    <p className="sample-notice">공식 이수 기록을 기준으로 예상 평점을 계산해요. 실제 성적은 바뀌지 않아요.</p>
    {options.status === 'loading' && <p role="status">재수강 정보를 불러오는 중입니다.</p>}
    {options.status === 'error' && <section className="panel" role="alert">
      <h2>재수강 정보를 불러오지 못했습니다</h2><p>{options.message}</p>
      <button type="button" className="button secondary" onClick={() => setAttempt(n => n + 1)}>다시 시도</button>
    </section>}
    {options.status === 'ready' && <>
      <Summary current={options.data.current} limit={options.data.retakeLimit} />
      {items.length === 0 ? <section className="panel"><h2>재수강할 수 있는 과목이 없습니다</h2>
        <p>C+ 이하로 받은 과목이 없거나, 이미 재수강 중입니다.</p></section> : <>
        <section className="panel">
          <h2>재수강할 수 있는 과목</h2>
          <p>C+ 이하로 받은 과목입니다. 재수강 최고 성적은 {options.data.maxGrade}이고, 재수강한 마지막 성적만 인정됩니다(학업이수가이드 기준).</p>
          <div className="table-scroll"><table className="retake-table">
            <thead><tr><th>과목</th><th>학점</th><th>받은 성적</th><th>이수 구분</th><th>예상 성적</th><th><span className="sr-only">로드맵</span></th></tr></thead>
            <tbody>{items.map(item => <tr key={item.courseId}>
              <td><strong>{item.name}</strong><br /><small>{item.code}</small></td>
              <td>{item.credits}</td>
              <td>{item.gradeLetter} <small>({termText(item.takenYear, item.termCode)})</small>
                {!item.countsTowardLimit && <><br /><span className="badge amber">한도 밖(F)</span></>}</td>
              <td>{CATEGORY_LABELS[item.recordCategory] ?? '교양·일반'}</td>
              <td><label className="field"><span className="sr-only">{item.name} 예상 성적</span>
                <select value={selection[item.courseId] ?? ''}
                  onChange={e => setSelection(s => ({ ...s, [item.courseId]: e.target.value }))}>
                  <option value="">고르지 않음</option>
                  {options.data.gradeOptions.map(g => <option key={g} value={g}>{g}</option>)}
                </select></label></td>
              <td><button type="button" className="button secondary" onClick={() => setAdding(item)}>로드맵에 넣기</button></td>
            </tr>)}</tbody>
          </table></div>
        </section>
        <Result state={result} reset={() => setSelection({})} />
        {adding && <AddToRoadmap key={adding.courseId} auth={auth} course={adding} close={() => setAdding(null)} />}
      </>}
    </>}
  </>;
}
