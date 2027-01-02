import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { apiRequest, getRoadmap } from '../api.js';
import { activityPayload, programs, programMeta, typeLabel } from '../activityCards.js';
import { TERM_LABELS } from '../trackInfo.js';
import { withoutPages } from '../sourceText.js';
import './activityDialog.css';

export function usePrograms(kind, enabled, { token, onUnauthenticated }, query = '', categoryId = '') {
  const [result, setResult] = useState({});
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([kind, query, categoryId, retry]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const items = await programs(kind, { token, onUnauthenticated }, signal, { query, categoryId });
        if (!signal.aborted) setResult({ key, items });
      } catch (error) {
        if (!signal.aborted && error.status !== 401) setResult({ key, error });
      }
    }, query ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, token, onUnauthenticated, kind, key, query, categoryId]);
  return { ...(enabled && result.key === key && result), reload: () => setRetry(n => n + 1) };
}

// named: 이름이 바로 위 제목에 없는 곳(카드 추가 창)에서만 이름 표시
export function ProgramInfo({ program, named }) {
  if (!program) return null;
  return <div className="program-info">
    {named && <strong>{program.name}</strong>}
    <div>{programMeta(program)}</div>
    {program.description && <p>{program.description}</p>}
    {withoutPages(program.sourceNote) && <small>출처: {withoutPages(program.sourceNote)}</small>}
  </div>;
}

function Picker({ kind, catalog, auth, value, change }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const extra = kind === 'EXTRACURRICULAR';
  const searching = extra && !!(query.trim() || filter);
  const filtered = usePrograms(kind, searching && !!catalog.items?.length, auth, query.trim(), filter);
  const result = searching && catalog.items?.length ? filtered : catalog;
  const options = new Map((catalog.items ?? []).map(p =>
    extra ? [p.categoryId, p.categoryName] : [p.programType, typeLabel(p.programType)]));
  const rows = extra ? result.items : result.items?.filter(p => (!filter || p.programType === filter)
    && p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const selected = rows?.find(p => p.id === value);
  return <>
    <div className="activity-filters">
      <label className="field">{extra ? '프로그램명' : '제도명'} 검색
        <input type="search" value={query} maxLength={extra ? 50 : undefined}
          onChange={e => { setQuery(e.target.value); change(''); }} />
      </label>
      <label className="field">{extra ? '카테고리' : '제도 유형'}
        <select value={filter} onChange={e => { setFilter(e.target.value); change(''); }}>
          <option value="">전체</option>
          {[...options].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
    </div>
    {result.error ? <div role="alert">{result.error.message}{' '}
      <button type="button" className="button secondary" onClick={result.reload}>다시 시도</button>
    </div> : !rows ? <div role="status">{searching ? '검색 중…' : '불러오는 중…'}</div>
      : !rows.length ? <div role="status">{catalog.items.length ? '검색 결과 없음' : '등록된 항목 없음'}</div>
      : <div className="program-options" role="radiogroup" aria-label="계획 선택">
        {rows.map(p => <label key={p.id}>
          <input type="radio" name="program" checked={value === p.id} onChange={() => change(p.id)} />
          <span>{p.name}<small>{programMeta(p)}</small></span>
        </label>)}
      </div>}
    <ProgramInfo program={selected} named />
  </>;
}

const kinds = { COURSE: '교과목', EXTRACURRICULAR: '비교과', ACADEMIC_PROGRAM: '학사제도', EXTERNAL: '교외활동' };

export default function ActivityDialog({ admin, roadmapId, terms, initialTerm, auth, catalogs, kind, setKind,
  close, onSaved, refreshGraduationSimulation }) {
  const dialog = useRef(null);
  const lock = useRef(false);
  const [termId, setTerm] = useState(initialTerm);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  function change(next) {
    setValue(next);
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    if (lock.current || kind === 'COURSE') return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      let card = saved;
      if (!card) {
        const body = activityPayload(kind, termId, value);
        card = await apiRequest('/roadmaps/' + roadmapId + '/items', { ...auth, method: 'POST', body: JSON.stringify(body) });
        setSaved(card);
        refreshGraduationSimulation();
      }
      const data = await getRoadmap(auth.token, roadmapId, auth.onUnauthenticated);
      onSaved(data, admin ? '카드를 추가했습니다.' : '카드를 추가했어요.', card.id);
    } catch (err) {
      setError(err.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <dialog className="item-dialog activity-dialog" ref={dialog} aria-labelledby="add-heading"
    onCancel={e => { e.preventDefault(); if (!lock.current && !saved) close(); }}>
    <form onSubmit={submit}>
      <h2 id="add-heading">카드 추가</h2>
      {saved ? <p role="status">카드는 저장했지만 로드맵을 다시 불러오지 못했어요.</p> :
        <fieldset disabled={busy} aria-label="카드 내용">
          <div className="view-controls" role="group" aria-label="카드 종류">
            {Object.entries(kinds).map(([id, label]) => <button key={id} type="button" aria-pressed={kind === id} onClick={() => {
              if (id !== kind) { setKind(id); change(''); }
            }}>{label}</button>)}
          </div>
          <label className="field">학기
            <select value={termId} onChange={e => setTerm(e.target.value)}>
              {terms.map(t => <option key={t.id} value={t.id}>{t.planYear}학년 {TERM_LABELS[t.termCode]}</option>)}
            </select>
          </label>
          {kind === 'EXTERNAL' ? <label className="field">활동명
            <input type="text" value={value} onChange={e => change(e.target.value)} placeholder="예: 교내 해커톤 참가" />
            <small>{value.trim().length} / 200</small>
          </label> : kind !== 'COURSE' && <Picker key={kind} kind={kind} catalog={catalogs[kind]} auth={auth}
            value={value} change={change} />}

        </fieldset>}
      {error && <div role="alert" className="form-error">{error}</div>}
      <div className="actions">
        {saved ? !busy && <Link to="/roadmaps">내 로드맵 목록</Link> :
          <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>}
        {kind === 'COURSE' ? <Link className="button" to={`/courses?roadmapId=${roadmapId}&termId=${termId}`}>교과목 검색</Link>
          : <button type="submit" className="button" disabled={busy || (!saved && kind !== 'EXTERNAL' && !value)}>
            {busy ? '처리 중…' : saved ? '다시 시도' : '추가'}</button>}
      </div>
    </form>
  </dialog>;
}
