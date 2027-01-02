import React, { useEffect, useRef, useState } from 'react';
import { amount } from '../academicRecords.js';
import {
  emptyDraft, getReflections, limit, ratings, reflectionBody, reflectionState, reflectionTerms, saveReflection,
} from '../reflections.js';
import ReflectionPlan from './ReflectionPlan.jsx';
import Tip from './Tip.jsx';
import './reflection.css';

function Summary({ term }) {
  const { courses, credits, activities, recognizedPoints } = term;
  return <section className="panel reflection">
    <dl className="ledger-summary">
      <div><dt>수강 과목</dt><dd>{courses.length}</dd></div>
      <div><dt><Tip text="그 학기에 받은 학점이에요. 재수강한 과목이 있으면 전체 취득 학점과 다를 수 있어요.">취득 학점</Tip></dt><dd>{amount(credits)}</dd></div>
      <div><dt>비교과 활동</dt><dd>{amount(activities?.length)}</dd></div>
      <div><dt>인정 포인트</dt><dd>{amount(recognizedPoints)}</dd></div>
    </dl>
    <div className="reflection-results">
      {courses.map(c => <span key={c.id}>{c.course.name} <b>{c.gradeLetter}</b></span>)}
      {activities?.map(a => <span key={a.id}>{a.programName ?? a.categoryName} <b>{amount(a.earnedPoints, 'pt')}</b></span>)}
    </div>
  </section>;
}

const fields = [
  ['wentWell', '잘된 점', '예: 전공 프로젝트를 끝까지 마무리했어요.'],
  ['nextChange', '다음 학기에 바꿀 점', '예: 자격증 공부를 학기 초부터 나눠서 할래요.'],
];

function ReflectionForm({ draft, setDraft, disabled, submit, cancel }) {
  return <form className="panel reflection" onSubmit={submit}>
    <fieldset disabled={disabled}>
      <legend>계획 대비 만족도</legend>
      <div className="reflection-ratings">
        {ratings.map((label, i) => <label key={label}>
          <input type="radio" name="satisfaction" checked={draft.satisfaction === i + 1}
            onChange={() => setDraft({ ...draft, satisfaction: i + 1 })} />
          <strong>{i + 1}점</strong> {label}
        </label>)}
      </div>
    </fieldset>
    {fields.map(([key, label, placeholder]) => <label className="field" key={key}>
      <span className="split">{label}<small>{draft[key].trim().length} / {limit}</small></span>
      <textarea disabled={disabled} rows={3} value={draft[key]} placeholder={placeholder}
        onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
    </label>)}
    <div className="split">
      <small>회고는 나만 볼 수 있어요.</small>
      <div className="actions">
        <button type="button" className="button secondary" disabled={disabled} onClick={cancel}>취소</button>
        <button className="button" disabled={disabled}>저장</button>
      </div>
    </div>
  </form>;
}

export default function SemesterReflection({ token, onUnauthenticated, rows, activities }) {
  const [terms, setTerms] = useState(null);
  const [key, select] = useState('');
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [written, setWritten] = useState(false);
  const [saved, setSaved] = useState(false);
  const lock = useRef(false);
  const term = terms?.find(t => t.key === key);
  const existing = term?.reflection;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    getReflections({ token, onUnauthenticated }, controller.signal).then(data => {
      if (!controller.signal.aborted) setTerms(reflectionTerms(data, rows, activities));
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [token, onUnauthenticated, rows, activities, retry]);

  function reset() {
    setError(''); setSaved(false); setDraft(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const body = reflectionBody(draft);
      const auth = { token, onUnauthenticated };
      if (!written) {
        await saveReflection(auth, term, body);
        setWritten(true);
      }
      const updated = reflectionTerms(await getReflections(auth), rows, activities);
      const record = updated.find(t => t.key === key)?.reflection;
      if (!record || Object.keys(body).some(k => record[k] !== body[k]))
        throw new Error('저장한 내용과 조회 결과가 다릅니다.');
      setTerms(updated);
      setWritten(false);
      setDraft(null);
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  // 학기 목록으로 돌아가기. 쓰던 내용이 있으면 확인
  function back() {
    if (draft && !window.confirm('저장하지 않은 내용이 사라져요. 나갈까요?')) return;
    reset(); select('');
  }

  return <div className="reflection">
    {!terms && !error && <p role="status">불러오는 중…</p>}
    {terms?.length === 0 && <p className="panel empty">성적이 확정되면 회고를 쓸 수 있어요.</p>}
    {!term && !!terms?.length && <div className="reflection-terms">
      {terms.map(t => <button key={t.key} className="panel split" onClick={() => select(t.key)}>
        <strong>{t.label}</strong><span className="badge" data-state={reflectionState(t)}>{reflectionState(t)}</span>
      </button>)}
    </div>}
    {term && <>
      <div className="reflection-title">
        <button type="button" className="cm-back" disabled={busy || written} onClick={back}>← 학기 목록</button>
        <h2>{term.label}</h2>
      </div>
      <Summary term={term} />
      {saved && <p className="callout" role="status">회고를 저장했어요.</p>}
      {!term.writable && !existing && <p className="callout">{term.resultsPosted ? '회고를 쓸 수 없는 학기예요.' : '성적이 확정되면 회고를 쓸 수 있어요.'}</p>}
      {draft ? <ReflectionForm {...{ draft, setDraft, submit }} disabled={busy || written} cancel={reset} />
        : (existing || term.writable) && <section className="panel reflection">
          {existing && <>
            <div><strong>계획 대비 만족도</strong>
              <p className="reflection-text">{existing.satisfaction}점, {ratings[existing.satisfaction - 1]}</p></div>
            {fields.map(([name, label]) => <div key={name}><strong>{label}</strong>
              <p className="reflection-text">{existing[name]}</p></div>)}
          </>}
          {term.writable && <div><button className={existing ? 'button secondary' : 'button'} onClick={() => {
            setSaved(false); setDraft(existing ?? emptyDraft);
          }}>{existing ? '회고 수정' : '회고 작성'}</button></div>}
        </section>}
      {existing && !draft && <ReflectionPlan key={key} {...{ token, onUnauthenticated }} />}
    </>}
    {busy && <p role="status">{written ? '저장 결과 확인 중…' : '저장 중…'}</p>}
    {error && <div className="panel split" role="alert">
      <span className="form-error">{written && '저장했지만 다시 불러오지 못했어요. '}{error}</span>
      {!terms && <button className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button>}
      {written && <button className="button secondary" onClick={submit}>다시 시도</button>}
    </div>}
  </div>;
}
