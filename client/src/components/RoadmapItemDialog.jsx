import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ProgramInfo } from './ActivityDialog.jsx';
import RecognizedTrackSelect from './RecognizedTrackSelect.jsx';
import Icon from './Icon.jsx';
import Tip from './Tip.jsx';
import { Link } from 'react-router';
import { getRoadmap } from '../api.js';
import { canAdd } from '../courseApi.js';
import { itemLabel } from '../roadmapBoard.js';
import { itemActions, itemChanges } from '../roadmapItems.js';
import { TERM_LABELS } from '../trackInfo.js';

const label = t => t.planYear + '학년 ' + TERM_LABELS[t.termCode];

export default function RoadmapItemDialog({ item, program, title, terms, roadmapId, token, onUnauthenticated, close, onSaved, refreshGraduationSimulation }) {
  const dialog = useRef(null);
  const lock = useRef(false);
  const source = terms.find(t => t.id === item.termId);
  const original = source.items.findIndex(i => i.id === item.id);
  const [termId, setTerm] = useState(source.id);
  const [position, setPosition] = useState(original);
  const [completed, setCompleted] = useState(item.isCompleted === true);
  const [note, setNote] = useState(item.resultNote ?? '');
  const [recognizedTrackId, setTrack] = useState(item.recognizedTrackId ?? '');
  const [tracks, setTracks] = useState([]);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [written, setWritten] = useState(false);
  const [error, setError] = useState('');
  const [check, setCheck] = useState(null);
  const [retry, setRetry] = useState(0);
  const actions = useMemo(() => itemActions({ token, onUnauthenticated }, roadmapId, item.id, refreshGraduationSimulation),
    [token, onUnauthenticated, roadmapId, item.id, refreshGraduationSimulation]);
  const moving = termId !== source.id;
  const isCourse = item.kind === 'COURSE';
  const needsCheck = moving && isCourse;
  const changes = itemChanges(item, { termId, position, completed, note, recognizedTrackId }, original);
  const enabled = Object.keys(changes).length > 0 && (!needsCheck || canAdd(check));

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    if (!isCourse) return;
    let active = true;
    // 옮기지 않아도 인정 트랙 후보를 알기 위해 지금 학기로 조회
    actions.check(termId).then(data => {
      if (!active) return;
      setCheck(data);
      setTracks(data.selectableTracks ?? []);
    }).catch(e => { if (active) setCheck({ error: e.message }); });
    return () => { active = false; };
  }, [actions, isCourse, termId, retry]);

  function cancel() {
    if (lock.current || written) return;
    if (deleting) { setDeleting(false); setError(''); }
    else close();
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current || (!written && !deleting && !enabled)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (!written) {
        if (deleting) await actions.remove();
        else await actions.update(changes);
        setWritten(true);
      }
      const data = await getRoadmap(token, roadmapId, onUnauthenticated);
      onSaved(data, deleting ? '카드를 삭제했습니다.' : '변경사항을 저장했습니다.', deleting ? null : item.id);
    } catch (e) {
      setError(e.details?.blockingIssues?.map(i => i.message).join(' ') || e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <dialog className="item-dialog" ref={dialog} aria-labelledby="item-heading"
    onCancel={e => { e.preventDefault(); cancel(); }}>
    <form onSubmit={submit}>
      <div className="split">
        <span className="badge">{itemLabel(item.kind)} · {label(source)}</span>
        {!written && <button type="button" className="close" aria-label="닫기" disabled={busy} onClick={cancel}>×</button>}
      </div>
      <h2 id="item-heading">{title}</h2>
      {written ? <p role="status">{deleting ? '삭제' : '저장'} 완료 · {busy ? '로드맵을 불러오는 중입니다.' : '로드맵을 다시 불러와 주세요.'}</p>
        : deleting ? <p>이 카드를 삭제할까요? 삭제한 계획과 결과 메모는 복구할 수 없습니다.</p>
          : <>
            {item.kind === 'COURSE' && <p>{item.courseCode ?? '코드 없음'} · {Number.isFinite(item.credits) ? item.credits + '학점' : '학점 정보 없음'}
              {item.isRetake && ' · 재수강'}</p>}
            <ProgramInfo program={program} />
            <label className="field">배치 학기
              <select value={termId} disabled={busy} onChange={e => {
                setTerm(e.target.value); setCheck(null); setError(''); setPosition(original);
              }}>
                {terms.map(t => <option key={t.id} value={t.id}>{label(t)}{t.id === source.id && ' (현재)'}</option>)}
              </select>
            </label>
            {moving ? <p>선택한 학기의 마지막에 추가됩니다.</p> : <div className="item-order">
              <span aria-live="polite">순서 {position + 1} / {source.items.length}</span>
              <Tip text="위로"><button type="button" className="icon-button" aria-label="위로" disabled={busy || position === 0}
                onClick={() => setPosition(position - 1)}><Icon name="up" /></button></Tip>
              <Tip text="아래로"><button type="button" className="icon-button" aria-label="아래로" disabled={busy || position === source.items.length - 1}
                onClick={() => setPosition(position + 1)}><Icon name="down" /></button></Tip>
            </div>}
            {check?.error && <p role="alert">{check.error} <button type="button" className="button secondary"
              onClick={() => { setCheck(null); setRetry(n => n + 1); }}>다시 {needsCheck ? '검증' : '조회'}</button></p>}
            {needsCheck && !check?.error && (!check ? <p role="status">배치 확인 중…</p> : <>
                {check.blockingIssues.map(i => <p className="form-error" role="alert" key={i.code}>{i.message}</p>)}
                {check.warnings.map((i, n) => <p className="callout" key={n}>{i.message}</p>)}
                {canAdd(check) && <p role="status">이동 가능 · 이동 후 계획 {check.plannedCredits}학점</p>}
              </>)}
            <RecognizedTrackSelect tracks={tracks} value={recognizedTrackId} disabled={busy} onChange={setTrack} />
            <label><input type="checkbox" checked={completed} disabled={busy}
              onChange={e => setCompleted(e.target.checked)} /> 계획 완료</label>
            {completed && item.completedAt && <time dateTime={item.completedAt}>완료 일시 · {new Date(item.completedAt).toLocaleString('ko-KR')}</time>}
            <small>완료 표시는 신청·승인, 공식 이수 내역이나 확정 포인트에 영향을 주지 않습니다.</small>
            <label className="field">결과 메모
              <textarea rows={4} maxLength={500} disabled={busy} value={note}
                placeholder="활동 결과나 회고를 기록하세요." onChange={e => setNote(e.target.value)} />
            </label>
            <div className="split">
              <button type="button" className="close-note" disabled={busy || !note} onClick={() => setNote('')}>메모 지우기</button>
              <small>{note.length} / 500</small>
            </div>
          </>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="actions">
        {written && !busy && <Link className="button secondary" to="/roadmaps">내 로드맵 목록</Link>}
        {!written && !deleting && <button className="button secondary danger" type="button" disabled={busy}
          onClick={() => { setDeleting(true); setError(''); }}>삭제</button>}
        {!written && <button type="button" className="button secondary" disabled={busy} onClick={cancel}>취소</button>}
        <button type="submit" className={'button' + (deleting && !written ? ' danger' : '')}
          disabled={busy || (!written && !deleting && !enabled)}>
          {busy ? '처리 중…' : written ? '다시 조회' : deleting ? '삭제' : needsCheck && check?.warnings?.length ? '주의 확인 후 저장' : '저장'}
        </button>
      </div>
    </form>
  </dialog>;
}
