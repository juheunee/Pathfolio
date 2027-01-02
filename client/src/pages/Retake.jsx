import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import SharingDialog from '../components/SharingDialog.jsx';
import Tip from '../components/Tip.jsx';
import { NEW_ROADMAP_LINK } from '../newRoadmap.js';
import { getMyRoadmaps, getRoadmap } from '../api.js';
import { canAdd, coursePlacement } from '../courseApi.js';
import { buildBoard } from '../roadmapBoard.js';
import { CATEGORY_LABELS, TERM_LABELS } from '../trackInfo.js';
import { changeText, getRetakeOptions, gpaText, retakeRequest, simulateRetakes } from '../retakeApi.js';

// S-27 재수강 시뮬레이션(RESULT-03). 공식 이수 기록 기준이라 로드맵과 상관없이 학생마다 하나
// 예상 성적으로 계산만 하고 성적은 바꾸지 않는다. 재수강 과목은 고른 로드맵의 학기에 재수강 카드로 넣을 수 있다

const termText = (year, code) => `${year}년 ${TERM_LABELS[code] ?? code}`;

// 바뀐 값은 '지금 → 예상'으로 나란히, 그대로면 값 하나만 표시
const Change = ({ now, next, diff }) => (next === now ? now
  : <>{now} → {next} <span className="retake-diff" data-down={diff.startsWith('-') || undefined}>{diff}</span></>);

// 지금 값과 예상 결과. 아래 표에서 예상 성적을 고르면 같은 자리에서 값이 바뀜
function Summary({ current, limit, state }) {
  const { after, gpaChange, retakeLimit, warnings = [] } = state.data ?? {};
  const limitHelp = `재학 중 ${limit.total}학점까지 재수강할 수 있어요. ${limit.perTerm == null ? '4학년은 학기 제한이 없어요.' : `정규학기에는 한 학기에 ${limit.perTerm}학점까지예요.`} F 과목과 계절학기는 빼고 세요.`;
  return <>
    <section className="metrics retake-summary" aria-live="polite" aria-busy={state.status === 'loading'}>
      <div className="panel"><h2><Tip text="P 과목은 평점에 들어가지 않고, F 과목은 들어가요.">평점</Tip></h2>
        <p><Change now={gpaText(current.gpa)} next={gpaText((after ?? current).gpa)} diff={changeText(gpaChange)} /></p></div>
      <div className="panel"><h2>취득 학점</h2>
        <p><Change now={current.earnedCredits} next={(after ?? current).earnedCredits} diff={changeText((after ?? current).earnedCredits - current.earnedCredits, 0)} /></p></div>
      <div className="panel"><h2><Tip text={limitHelp}>재수강 한도</Tip></h2>
        <p>{retakeLimit ? retakeLimit.used + retakeLimit.selected : limit.used} / {limit.total}</p></div>
    </section>
    {state.status === 'error' && <p role="alert" className="form-error">{state.message}</p>}
    {warnings.map(w => <p className="callout" role="alert" key={w.code}>{w.message}</p>)}
  </>;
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

  if (saved) return <SharingDialog onClose={close}>
    <h2 id="sharing-title">로드맵에 추가했어요</h2>
    <p role="status">{course.name}</p>
    <div className="actions">
      <button type="button" className="button secondary" onClick={close}>닫기</button>
      <Link className="button" to={`/roadmaps/${roadmapId}/edit`} state={{ focusTerm: termId }}>로드맵에서 보기</Link>
    </div>
  </SharingDialog>;
  if (maps?.length === 0) return <SharingDialog onClose={close}>
    <h2 id="sharing-title">아직 로드맵이 없어요</h2>
    <div className="actions">
      <button type="button" className="button secondary" onClick={close}>닫기</button>
      <Link className="button" to={'/roadmaps' + NEW_ROADMAP_LINK}>로드맵 만들기</Link>
    </div>
  </SharingDialog>;
  return <SharingDialog busy={busy} onClose={close}>
      <h2 id="sharing-title">로드맵에 추가</h2>
      <p>{course.name} (재수강)</p>
      <div className="course-fields">
        <label className="field">로드맵<select value={roadmapId} disabled={busy || !maps?.length} onChange={e => setRoadmap(e.target.value)}>
          {maps?.map(m => <option key={m.id} value={m.id}>{m.title}{m.isRepresentative ? ' (대표)' : ''}</option>)}
        </select></label>
        <label className="field">학기<select value={termId} disabled={busy || !terms.length} onChange={e => setTerm(e.target.value)}>
          <option value="">학기 선택</option>
          {terms.map(t => <option key={t.id} value={t.id}>{t.planYear}학년 {TERM_LABELS[t.termCode]}</option>)}
        </select></label>
      </div>
      {termId && (!check ? <p role="status">확인 중…</p> : check.error ? <p role="alert">{check.error}</p> : <>
        {check.blockingIssues.map(i => <p className="form-error" role="alert" key={i.code}>{i.message}</p>)}
        {check.warnings.map((w, n) => <p className="callout" key={w.code + n}>{w.message}</p>)}
        {canAdd(check) && <p role="status">추가하면 이 학기는 {check.plannedCredits}학점이에요.</p>}
      </>)}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="actions">
        <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>
        <button type="button" className="button" disabled={busy || !canAdd(check)} onClick={save}>{busy ? '추가 중…' : '추가'}</button>
      </div>
  </SharingDialog>;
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
    setResult(r => ({ status: 'loading', data: r.data })); // 계산하는 동안 이전 값을 남겨 숫자가 깜빡이지 않게 함
    const timer = setTimeout(() => {
      simulateRetakes(auth, list, controller.signal)
        .then(data => { if (!controller.signal.aborted) setResult({ status: 'ready', data }); })
        .catch(e => { if (!controller.signal.aborted && e.status !== 401) setResult({ status: 'error', message: e.message }); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [auth, request]);

  return <>
    <PageTitle title="재수강 시뮬레이션" />
    {options.status === 'loading' && <p role="status">불러오는 중…</p>}
    {options.status === 'error' && <section className="panel split" role="alert">
      <p>{options.message}</p>
      <button type="button" className="button secondary" onClick={() => setAttempt(n => n + 1)}>다시 시도</button>
    </section>}
    {options.status === 'ready' && <>
      <Summary current={options.data.current} limit={options.data.retakeLimit} state={result} />
      {items.length === 0 ? <section className="panel"><h2>재수강할 수 있는 과목이 없어요</h2>
        <p>C+ 이하로 받은 과목만 재수강할 수 있어요.</p></section> : <>
        <section className="panel">
          <div className="split">
            <h2><Tip text={`C+ 이하로 받은 과목이에요. 재수강하면 ${options.data.maxGrade}까지 받을 수 있고, 마지막 성적만 인정돼요.`}>재수강할 수 있는 과목</Tip></h2>
            {retakes.length > 0 && <button type="button" className="button secondary" onClick={() => setSelection({})}>초기화</button>}
          </div>
          <div className="table-scroll"><table className="retake-table">
            <thead><tr><th>과목</th><th>학점</th><th>받은 성적</th><th>이수구분</th><th>예상 성적</th><th><span className="sr-only">로드맵</span></th></tr></thead>
            <tbody>{items.map(item => <tr key={item.courseId}>
              <td><strong>{item.name}</strong><br /><small>{item.code}</small></td>
              <td>{item.credits}</td>
              <td>{item.gradeLetter} <small>({termText(item.takenYear, item.termCode)})</small>
                {!item.countsTowardLimit && <span className="badge"><Tip text="F 과목은 재수강 한도에 들어가지 않아요.">한도 제외</Tip></span>}</td>
              <td>{CATEGORY_LABELS[item.recordCategory] ?? '교양·일반'}</td>
              <td><label className="field"><span className="sr-only">{item.name} 예상 성적</span>
                <select value={selection[item.courseId] ?? ''}
                  onChange={e => setSelection(s => ({ ...s, [item.courseId]: e.target.value }))}>
                  <option value="">선택</option>
                  {options.data.gradeOptions.map(g => <option key={g} value={g}>{g}</option>)}
                </select></label></td>
              <td><button type="button" className="button secondary" aria-label={`${item.name} 로드맵에 추가`} onClick={() => setAdding(item)}>로드맵에 추가</button></td>
            </tr>)}</tbody>
          </table></div>
        </section>

        {adding && <AddToRoadmap key={adding.courseId} auth={auth} course={adding} close={() => setAdding(null)} />}
      </>}
    </>}
  </>;
}
