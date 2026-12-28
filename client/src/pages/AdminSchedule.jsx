import React, { useEffect, useState } from 'react';
import EventImport from '../components/EventImport.jsx';
import PageTitle from '../components/PageTitle.jsx';
import './adminSchedule.css';
import { BY_SEMESTER, deleteEvent, emptyForm, eventCategories, eventTerms, listEvents, saveEvent, targetText, toForm } from '../adminSchedule.js';

// S-20 학사일정 관리: 목록, 단건 등록, CSV 일괄 등록, 수정, 삭제
export default function AdminSchedule({ token, onUnauthenticated }) {
  const auth = { token, onUnauthenticated };
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', error: false });

  useEffect(() => {
    let active = true;
    listEvents({ token, onUnauthenticated }).then(body => {
      if (!active) return;
      if (!Array.isArray(body?.items)) throw new Error('학사일정 응답 형식을 확인해야 합니다.');
      setState({ status: 'ready', items: body.items });
    }).catch(error => {
      if (active && error.status !== 401) setState({ status: 'error', message: error.message });
    });
    return () => { active = false; };
  }, [token, onUnauthenticated, attempt]);

  const set = key => event => setForm(f => ({ ...f, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const start = item => { setEditing(item); setForm(item ? toForm(item) : emptyForm); setMessage({ text: '', error: false }); };

  // 저장, 삭제 공통: 성공하면 입력칸을 비우고 목록 다시 조회
  async function run(action, done) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setMessage({ text: done, error: false });
      setEditing(null);
      setForm(emptyForm);
      setAttempt(value => value + 1);
    } catch (error) {
      const detail = Array.isArray(error.details) ? error.details.map(d => d.message).join(' ') : '';
      if (error.status !== 401) setMessage({ text: detail || error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    run(() => saveEvent(auth, editing?.id, form), editing ? '일정을 수정했습니다.' : '일정을 등록했습니다.');
  }

  function remove() {
    if (!window.confirm(`'${editing.title}' 일정을 삭제할까요? 삭제한 일정은 되돌릴 수 없습니다.`)) return;
    run(() => deleteEvent(auth, editing.id), '일정을 삭제했습니다.');
  }

  return <>
    <PageTitle title="학사일정 관리" />
    <form className="panel schedule-form" onSubmit={submit} aria-labelledby="schedule-form-title">
      <div className="split">
        <h2 id="schedule-form-title">{editing ? '일정 수정' : '일정 등록'}</h2>
        {editing && <button type="button" className="button secondary" onClick={() => start(null)}>새 일정 등록으로</button>}
      </div>
      <fieldset disabled={busy}>
        <label className="field">제목<input required maxLength={200} value={form.title} onChange={set('title')} /></label>
        <div className="schedule-row">
          <label className="field">분류<select value={form.category} onChange={set('category')}>
            {Object.entries(eventCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label className="field">시작일<input type="date" required value={form.startDate} onChange={set('startDate')} /></label>
          <label className="field">종료일<input type="date" required min={form.startDate || undefined} value={form.endDate} onChange={set('endDate')} /></label>
        </div>
        <div className="schedule-row">
          <label className="field">대상 학년<select value={form.targetGrade} onChange={set('targetGrade')}>
            <option value="">전 학년</option>
            {[1, 2, 3, 4].map(g => <option key={g} value={g}>{g}학년</option>)}
            <option value={BY_SEMESTER}>재학 학기로 지정</option>
          </select></label>
          <label className="field">대상 학기 연도<input type="number" min={2000} max={2100} placeholder="예: 2027"
            value={form.targetYear} onChange={set('targetYear')} /></label>
          <label className="field">대상 학기<select value={form.targetTermCode} onChange={set('targetTermCode')}>
            <option value="">학기 무관</option>
            {Object.entries(eventTerms).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        {form.targetGrade === BY_SEMESTER && <div className="schedule-row">
          {[['targetSemesterFrom', '시작 재학 학기'], ['targetSemesterTo', '끝 재학 학기']].map(([key, label]) =>
            <label className="field" key={key}>{label}<select required value={form[key]} onChange={set(key)}>
              <option value="">선택</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}학기 ({Math.ceil(n / 2)}학년 {n % 2 || 2}학기)</option>)}
            </select></label>)}
        </div>}
        <p className="sample-notice">대상 학기는 로드맵의 어느 학기 칸에 보일지 정합니다. 연도와 학기를 함께 고르거나 둘 다 비워 두세요.</p>
        <label className="field">설명<textarea rows={2} maxLength={1000} value={form.description} onChange={set('description')} /></label>
        <label className="field">출처<input maxLength={1000} placeholder="예: 학사 공지 URL" value={form.sourceNote} onChange={set('sourceNote')} /></label>
        <label className="term-option"><input type="checkbox" checked={form.isSample} onChange={set('isSample')} />시연용 예시 일정(공식 일정 아님)</label>
      </fieldset>
      {message.text && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'form-error' : undefined}>{message.text}</p>}
      <div className="actions">
        {editing && <button type="button" className="button secondary danger" disabled={busy} onClick={remove}>일정 삭제</button>}
        <button type="submit" className="button" disabled={busy}>{busy ? '저장하는 중' : editing ? '수정 저장' : '등록'}</button>
      </div>
    </form>

    <EventImport auth={auth} onImported={() => setAttempt(value => value + 1)} />

    {state.status === 'loading' && <p role="status">학사일정을 불러오는 중입니다.</p>}
    {state.status === 'error' && <section className="panel" role="alert">
      <h2>학사일정을 불러오지 못했습니다</h2>
      <p>{state.message}</p>
      <button type="button" className="button secondary" onClick={() => { setState({ status: 'loading' }); setAttempt(v => v + 1); }}>다시 시도</button>
    </section>}
    {state.status === 'ready' && <section className="panel">
      <h2>등록된 일정 {state.items.length}건</h2>
      {state.items.length === 0 ? <p>아직 등록된 일정이 없습니다.</p> : <div className="table-scroll"><table className="schedule-table">
        <thead><tr><th scope="col">기간</th><th scope="col">제목</th><th scope="col">분류</th><th scope="col">대상</th><th scope="col">관리</th></tr></thead>
        <tbody>{state.items.map(item => <tr key={item.id}>
          <td>{item.startDate === item.endDate ? item.startDate : item.startDate + ' ~ ' + item.endDate}</td>
          <td>{item.title} {item.isSample && <span className="badge amber">예시</span>}</td>
          <td>{eventCategories[item.category]}</td>
          <td>{targetText(item)}</td>
          <td><button type="button" className="button secondary" onClick={() => start(item)}
            aria-label={item.title + ' 수정'}>수정</button></td>
        </tr>)}</tbody>
      </table></div>}
    </section>}
  </>;
}
