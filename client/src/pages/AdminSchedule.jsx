import React, { useEffect, useRef, useState } from 'react';
import EventImport from '../components/EventImport.jsx';
import Icon from '../components/Icon.jsx';
import PageTitle from '../components/PageTitle.jsx';
import SharingDialog from '../components/SharingDialog.jsx';
import Tip from '../components/Tip.jsx';
import './adminSchedule.css';
import { periodText, todayText } from '../academicEvents.js';
import { BY_SEMESTER, deleteEvent, emptyForm, eventCategories, eventTerms, listEvents, saveEvent, targetText, termText, toForm } from '../adminSchedule.js';

// S-20 학사일정 관리: 목록, 단건 등록, CSV 일괄 등록, 수정, 삭제
export default function AdminSchedule({ token, onUnauthenticated }) {
  const auth = { token, onUnauthenticated };
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // 열린 창: { mode: 'form' | 'delete' | 'import', item }
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const noticeRef = useRef(null);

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

  // 누른 버튼이 사라질 수 있어 결과 안내로 초점 이동
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);

  const open = (mode, item) => { setNotice(''); setDialog({ mode, item }); };
  const close = () => setDialog(null);
  // 저장, 삭제 성공 후 창을 닫고 목록 다시 조회
  const done = message => { close(); setNotice(message); setAttempt(value => value + 1); };

  const today = todayText();
  const items = state.items ?? [];
  const ended = items.filter(item => item.endDate < today);
  const current = items.filter(item => item.endDate >= today);

  return <>
    <PageTitle title="학사일정 관리">
      <button type="button" className="button secondary" onClick={() => open('import')}>CSV로 등록</button>
      <button type="button" className="button" onClick={() => open('form')}>새 일정 등록</button>
    </PageTitle>
    {notice && <p role="status" tabIndex={-1} ref={noticeRef} className="callout">{notice}</p>}
    {state.status === 'loading' && <p role="status">학사일정을 불러오는 중입니다.</p>}
    {state.status === 'error' && <section className="panel" role="alert">
      <h2>학사일정을 불러오지 못했습니다</h2>
      <p>{state.message}</p>
      <button type="button" className="button secondary" onClick={() => { setState({ status: 'loading' }); setAttempt(v => v + 1); }}>다시 시도</button>
    </section>}
    {state.status === 'ready' && <section className="panel">
      <h2>예정된 일정 {current.length}건</h2>
      {current.length > 0 ? <EventTable items={current} today={today} open={open} /> : <p>예정된 일정이 없습니다.</p>}
      {ended.length > 0 && <details className="ended-events">
        <summary>지난 일정 {ended.length}건</summary>
        <EventTable items={ended} today={today} open={open} />
      </details>}
    </section>}

    {dialog?.mode === 'form' && <EventForm item={dialog.item} auth={auth} close={close} done={done} />}
    {dialog?.mode === 'delete' && <DeleteDialog item={dialog.item} auth={auth} close={close} done={done} />}
    {dialog?.mode === 'import' && <EventImport auth={auth} onClose={close} onImported={done} />}
  </>;
}

function EventTable({ items, today, open }) {
  return <div className="table-scroll"><table className="schedule-table">
    <thead><tr>
      <th scope="col">기간</th><th scope="col">제목</th><th scope="col">분류</th><th scope="col">대상</th>
      <th scope="col"><Tip text="로드맵의 해당 학기 칸에 일정이 표시됩니다. '-'는 학생 홈에만 표시되는 일정입니다.">표시 학기</Tip></th>
      <th scope="col">관리</th>
    </tr></thead>
    <tbody>{items.map(item => <tr key={item.id}>
      <td>{periodText(item)}</td>
      <td>{item.title}
        {item.startDate <= today && item.endDate >= today && <> <span className="badge">진행 중</span></>}
        {item.isSample && <> <span className="badge amber">예시</span></>}</td>
      <td>{eventCategories[item.category]}</td>
      <td>{targetText(item)}</td>
      <td>{termText(item)}</td>
      <td><div className="row-actions">
        {[['form', '수정', 'pencil'], ['delete', '삭제', 'trash']].map(([mode, label, icon]) => <Tip key={mode} text={label}>
          <button type="button" className={'icon-button ' + mode} aria-label={item.title + ' ' + label}
            onClick={() => open(mode, item)}><Icon name={icon} /></button></Tip>)}
      </div></td>
    </tr>)}</tbody>
  </table></div>;
}

// 저장, 삭제 공통: 처리 중 중복 요청을 막고 실패 이유를 창 안에 표시
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action, success) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      success();
    } catch (e) {
      const detail = Array.isArray(e.details) ? e.details.map(d => d.message).join(' ') : '';
      if (e.status !== 401) setError(detail || e.message);
      setBusy(false);
    }
  }
  return { busy, error, run };
}

function DeleteDialog({ item, auth, close, done }) {
  const { busy, error, run } = useAction();
  return <SharingDialog busy={busy} onClose={close}>
    <h2 id="sharing-title">일정 삭제</h2>
    <p><strong>{item.title}</strong><br />{periodText(item)}</p>
    <p>학생 홈과 로드맵에서도 사라지며 복구할 수 없습니다.</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="actions">
      <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>
      <button type="button" className="button danger" disabled={busy}
        onClick={() => run(() => deleteEvent(auth, item.id), () => done(`'${item.title}' 일정을 삭제했습니다.`))}>{busy ? '처리 중…' : '삭제'}</button>
    </div>
  </SharingDialog>;
}

function EventForm({ item, auth, close, done }) {
  const [initial] = useState(() => (item ? toForm(item) : emptyForm));
  const [form, setForm] = useState(initial);
  const { busy, error, run } = useAction();
  const set = key => event => setForm(f => ({ ...f, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));

  function cancel() {
    const changed = Object.keys(form).some(key => form[key] !== initial[key]);
    if (!changed || window.confirm('저장하지 않은 내용을 버리고 닫을까요?')) close();
  }

  function submit(event) {
    event.preventDefault();
    run(() => saveEvent(auth, item?.id, form), () => done(`'${form.title.trim()}' 일정을 ${item ? '수정' : '등록'}했습니다.`));
  }

  return <SharingDialog busy={busy} onClose={cancel}>
    <form className="schedule-form" onSubmit={submit}>
      <h2 id="sharing-title">{item ? '일정 수정' : '새 일정 등록'}</h2>
      <fieldset disabled={busy}>
        <label className="field">제목<input autoFocus required maxLength={200} value={form.title} onChange={set('title')} /></label>
        <div className="schedule-row">
          <label className="field">시작일<input type="date" required value={form.startDate} onChange={set('startDate')} /></label>
          <label className="field">종료일<input type="date" required min={form.startDate || undefined} value={form.endDate} onChange={set('endDate')} /></label>
        </div>
        <div className="schedule-row">
          <label className="field">분류<select value={form.category} onChange={set('category')}>
            {Object.entries(eventCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label className="field">대상<select value={form.targetGrade} onChange={set('targetGrade')}>
            <option value="">전 학년</option>
            {[1, 2, 3, 4].map(g => <option key={g} value={g}>{g}학년</option>)}
            <option value={BY_SEMESTER}>재학 학기로 지정</option>
          </select></label>
        </div>
        {form.targetGrade === BY_SEMESTER && <div className="schedule-row">
          {[['targetSemesterFrom', '시작 학기'], ['targetSemesterTo', '끝 학기']].map(([key, label]) =>
            <label className="field" key={key}>{label}<select required value={form[key]} onChange={set(key)}>
              <option value="">선택</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}학기 ({Math.ceil(n / 2)}학년 {n % 2 || 2}학기)</option>)}
            </select></label>)}
        </div>}
        <div className="schedule-row">
          <label className="field">로드맵 표시 학기<select value={form.targetTermCode} onChange={set('targetTermCode')}>
            <option value="">표시 안 함</option>
            {Object.entries(eventTerms).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {form.targetTermCode && <label className="field">연도<input type="number" required min={2000} max={2100} placeholder="예: 2027"
            value={form.targetYear} onChange={set('targetYear')} /></label>}
        </div>
        <label className="field">설명 (선택)<textarea rows={2} maxLength={1000} value={form.description} onChange={set('description')} /></label>
        <label className="field">출처 (선택)<input maxLength={1000} placeholder="예: 학사 공지 주소" value={form.sourceNote} onChange={set('sourceNote')} /></label>
        <label className="term-option"><input type="checkbox" checked={form.isSample} onChange={set('isSample')} />공식 일정이 아닌 예시로 표시</label>
      </fieldset>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="actions">
        <button type="button" className="button secondary" disabled={busy} onClick={cancel}>취소</button>
        <button type="submit" className="button" disabled={busy}>{busy ? '저장하는 중' : item ? '저장' : '등록'}</button>
      </div>
    </form>
  </SharingDialog>;
}
