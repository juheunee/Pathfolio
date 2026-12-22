import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getRoadmap } from '../api.js';
import { canRemoveTerm, careerYears, extraTerms, goalChanges, goalKinds, savePlan } from '../roadmapPlans.js';

export default function RoadmapPlanDialog({ selection, roadmapId, token, onUnauthenticated, close, refresh }) {
  const { year, goal, options, term } = selection;
  const isTerm = Boolean(options || term);
  const dialog = useRef(null);
  const lock = useRef(false);
  const [code, setCode] = useState(options?.find(o => !o.disabled)?.code ?? '');
  const [draft, setDraft] = useState({
    yearAfterGraduation: year, kind: goal?.kind ?? 'EMPLOYMENT', title: goal?.title ?? '', memo: goal?.memo ?? '',
  });
  const [deleting, setDeleting] = useState(Boolean(term));
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState('');
  const [error, setError] = useState('');
  const changes = isTerm ? { planYear: year, termCode: code } : goalChanges(draft, goal);
  const allowed = deleting ? (term ? canRemoveTerm(term) : Boolean(goal?.id))
    : isTerm ? options.some(o => o.code === code && !o.disabled) : changes && Object.keys(changes).length > 0;
  const title = isTerm ? (term ? '학기 삭제' : year + '학년 학기 추가')
    : deleting ? '목표 삭제' : goal ? '진로 목표 수정' : '진로 목표 추가';

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  function cancel() {
    if (lock.current) return;
    if (deleting && goal && !reload) { setDeleting(false); setError(''); }
    else close();
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current || (!reload && !allowed)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let message = reload;
    try {
      if (!message) {
        try {
          await savePlan({ token, onUnauthenticated }, roadmapId, isTerm ? 'terms' : 'milestones',
            term?.id ?? goal?.id, deleting ? null : changes);
          message = (isTerm ? '학기를 ' : '목표를 ') + (deleting ? '삭제했습니다.' : '저장했습니다.');
        } catch (e) {
          if (!isTerm || e.status !== 409) throw e;
          message = e.message;
        }
        // 저장 또는 학기 충돌 이후에는 상세 조회만 재시도한다.
        setReload(message);
      }
      const data = await getRoadmap(token, roadmapId, onUnauthenticated);
      refresh(data, message);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  return <dialog ref={dialog} className="item-dialog plan-dialog" aria-labelledby="plan-title"
    onCancel={e => { e.preventDefault(); if (!reload) cancel(); }}>
    <form onSubmit={submit}>
      <div className="split">
        <h2 id="plan-title">{title}</h2>
        {!reload && <button type="button" className="close" aria-label="닫기" disabled={busy} onClick={close}>×</button>}
      </div>
      {reload ? <p role="status">{reload} {busy ? '로드맵을 불러오는 중입니다.' : '로드맵을 다시 조회해 주세요.'}</p>
        : deleting ? <>
          <strong>{term ? year + '학년 ' + extraTerms[term.termCode] : '졸업 후 ' + year + '년차 · ' + goal.title}</strong>
          <p>{term ? '이 빈 학기를 삭제할까요?' : '목표와 메모를 삭제할까요? 삭제한 내용은 복구할 수 없습니다.'}</p>
        </> : isTerm ? <fieldset disabled={busy}>
          <legend>추가할 학기</legend>
          {options.map(o => <label key={o.code}>
            <input type="radio" name="term" value={o.code} checked={code === o.code}
              disabled={o.disabled} onChange={() => setCode(o.code)} /> {o.label}{o.disabled && ' · 추가됨'}
          </label>)}
        </fieldset> : <>
          <div className="goal-fields">
            <label className="field">졸업 후 연차
              <select value={draft.yearAfterGraduation} disabled={busy}
                onChange={e => setDraft({ ...draft, yearAfterGraduation: Number(e.target.value) })}>
                {careerYears.map(y => <option key={y} value={y}>{y}년차</option>)}
              </select>
            </label>
            <label className="field">목표 유형
              <select value={draft.kind} disabled={busy} onChange={e => setDraft({ ...draft, kind: e.target.value })}>
                {Object.entries(goalKinds).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </label>
          </div>
          <label className="field">목표 제목
            <input type="text" required maxLength={200} autoFocus disabled={busy} value={draft.title}
              onChange={e => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <small>{draft.title.length} / 200 {draft.title && !draft.title.trim() && '· 공백만 입력할 수 없습니다.'}</small>
          <label className="field">메모 (선택)
            <textarea rows={4} maxLength={500} disabled={busy} value={draft.memo}
              onChange={e => setDraft({ ...draft, memo: e.target.value })} />
          </label>
          <small>{draft.memo.length} / 500</small>
        </>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="actions">
        {reload && !busy && <Link className="button secondary" to="/roadmaps">내 로드맵 목록</Link>}
        {!reload && goal && !deleting && <button type="button" className="button secondary danger" disabled={busy}
          onClick={() => { setDeleting(true); setError(''); }}>목표 삭제</button>}
        {!reload && <button type="button" className="button secondary" disabled={busy} onClick={cancel}>취소</button>}
        <button type="submit" className={'button' + (deleting && !reload ? ' danger' : '')}
          disabled={busy || (!reload && !allowed)}>
          {busy ? '처리 중…' : reload ? '다시 조회' : deleting ? '삭제 확정' : isTerm ? '학기 추가' : '저장'}
        </button>
      </div>
    </form>
  </dialog>;
}
