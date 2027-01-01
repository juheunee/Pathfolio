import React, { useEffect, useRef, useState } from 'react';
import { amount, statusLabels } from '../academicRecords.js';
import {
  emptyDraft, getReflections, limit, ratings, reflectionBody, reflectionState, reflectionTerms, saveReflection,
} from '../reflections.js';
import ReflectionPlan from './ReflectionPlan.jsx';
import './reflection.css';

function Summary({ term }) {
  const { courses, credits, activities, recognizedPoints } = term;
  return <section className="panel reflection">
    <h3>{term.label} 학업 결과</h3>
    <dl className="ledger-summary">
      <div><dt>수강 과목</dt><dd>{courses.length}과목</dd></div>
      <div><dt>학기 취득</dt><dd>{amount(credits, '학점')}</dd></div>
      <div><dt>비교과 활동</dt><dd>{amount(activities?.length, '건')}</dd></div>
      <div><dt>비교과 인정</dt><dd>{amount(recognizedPoints, ' pt')}</dd></div>
    </dl>
    <div className="reflection-results">
      {courses.map(c => <span key={c.id}>{c.course.name} · {statusLabels[c.outcome] ?? '결과 확인 중'} {c.gradeLetter}</span>)}
      {activities?.map(a => <span key={a.id}>{a.programName ?? a.categoryName} · 획득 {amount(a.earnedPoints, ' pt')}</span>)}
    </div>
    <p className="ledger-hint">해당 학기 성적 기록을 기준으로 한 취득 학점입니다. 재수강을 반영한 누적 취득 학점과 다를 수 있습니다. — 표시는 정보가 없는 항목입니다.</p>
  </section>;
}

const fields = [
  ['wentWell', '잘된 점', '전공 프로젝트를 마무리하고 관심 분야를 구체화했다.'],
  ['nextChange', '다음 학기에 바꿀 점', '학기 초부터 자격증 공부와 프로젝트 일정을 분산해서 진행한다.'],
];

function ReflectionForm({ draft, setDraft, disabled, submit, cancel }) {
  return <form className="panel reflection" onSubmit={submit}>
    <fieldset disabled={disabled}>
      <legend>계획 대비 학기 만족도</legend>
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
      <small>모든 항목을 작성해 주세요. 본인만 볼 수 있습니다.</small>
      <div className="actions">
        <button type="button" className="button secondary" disabled={disabled} onClick={cancel}>취소</button>
        <button className="button" disabled={disabled}>회고 저장</button>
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

  return <div className="reflection">
    <div className="panel split">
      <div><h2>학기 회고</h2><p className="ledger-hint">결과가 반영된 학기마다 한 건씩 작성할 수 있습니다.</p></div>
      {!!terms?.length && <label className="field">회고할 학기
        <select value={key} disabled={busy || written} onChange={e => {
          if (draft && !window.confirm('저장하지 않은 내용을 버리고 학기를 변경할까요?')) return;
          reset(); select(e.target.value);
        }}>
          <option value="">학기를 선택하세요</option>
          {terms.map(t => <option key={t.key} value={t.key}>{t.label} · {reflectionState(t)}</option>)}
        </select>
      </label>}
    </div>
    {!terms && !error && <p role="status">회고 목록을 불러오는 중입니다.</p>}
    {terms?.length === 0 && <p className="panel empty">아직 회고할 학기가 없습니다. 종강 후 이수 결과가 반영되면 확인해 주세요.</p>}
    {!term && !!terms?.length && <div className="reflection-terms">
      {terms.map(t => <button key={t.key} className="panel split" onClick={() => select(t.key)}>
        <strong>{t.label}</strong><span className="badge">{reflectionState(t)}</span>
      </button>)}
    </div>}
    {term && <>
      <Summary term={term} />
      {saved && <p className="callout" role="status">회고를 저장했습니다.</p>}
      {!term.writable && <p className="callout">{term.resultsPosted ? '현재 작성할 수 없는 학기입니다.' : '결과가 아직 확정되지 않았습니다.'}</p>}
      {draft ? <ReflectionForm {...{ draft, setDraft, submit }} disabled={busy || written} cancel={reset} />
        : (existing || term.writable) && <section className="panel reflection">
          {existing && <>
            <h3>계획 대비 만족도 · {existing.satisfaction}점 {ratings[existing.satisfaction - 1]}</h3>
            {fields.map(([name, label]) => <div key={name}><strong>{label}</strong>
              <p className="reflection-text">{existing[name]}</p></div>)}
          </>}
          {term.writable && <div><button className="button" onClick={() => {
            setSaved(false); setDraft(existing ?? emptyDraft);
          }}>{existing ? '회고 수정' : '회고 작성'}</button></div>}
        </section>}
      {existing && !draft && <ReflectionPlan key={key} {...{ token, onUnauthenticated }} />}
    </>}
    {busy && <p role="status">{written ? '저장 결과 확인 중…' : '저장 중…'}</p>}
    {error && <div className="panel split" role="alert">
      <span className="form-error">{written && '저장 요청은 성공했지만 확인하지 못했습니다. '}{error}</span>
      {!terms && <button className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button>}
      {written && <button className="button secondary" onClick={submit}>다시 조회</button>}
    </div>}
  </div>;
}
