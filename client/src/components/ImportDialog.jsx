import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getRoadmap } from '../api.js';
import { canAdd } from '../courseApi.js';
import { buildBoard, itemLabel } from '../roadmapBoard.js';
import { extraTerms } from '../roadmapPlans.js';
import { TERM_LABELS } from '../trackInfo.js';
import { checkImport, importOperation, importRequest, sharingError } from '../sharing.js';
import SharingDialog from './SharingDialog.jsx';

const termName = t => t.planYear + '학년 ' + (extraTerms[t.termCode] || TERM_LABELS[t.termCode]);

function Target({ maps, targetId, termId, selectMap, selectTerm, terms, busy }) {
  const target = maps.find(m => m.id === targetId);
  return <>
    <label className="field">대상 로드맵
      <select disabled={busy} value={targetId} onChange={e => selectMap(e.target.value)}>
        <option value="">로드맵 선택</option>
        {maps.map(m => <option key={m.id} value={m.id}>{m.title}{m.isRepresentative && ' · 대표'}</option>)}
      </select>
    </label>
    {target && <>
      <small>{target.primaryTrack.name} · {target.secondaryTrack.name} / {target.job?.name || '직무 미설정'}</small>
      <label className="field">대상 학기
        <select disabled={busy || !terms.length} value={termId} onChange={e => selectTerm(e.target.value)}>
          <option value="">학기 선택</option>
          {terms.map(t => <option key={t.id} value={t.id}>{termName(t)}</option>)}
        </select>
      </label>
    </>}
  </>;
}

export default function ImportDialog({ map, selection, maps, auth, refresh, onClose }) {
  const { item, title } = selection;
  const [choosing, setChoosing] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [termId, setTermId] = useState('');
  const [terms, setTerms] = useState([]);
  const [check, setCheck] = useState(null);
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  const lock = useRef(false);
  const [recheck, setRecheck] = useState(false);
  const close = () => onClose(recheck);
  const { token, onUnauthenticated } = auth;
  const original = item && map.terms.find(t => t.id === item.termId);
  const target = maps?.find(m => m.id === targetId);
  const term = terms.find(t => t.id === termId);
  const owner = maps?.some(m => m.id === map.id);
  const operation = useMemo(() => {
    if (item && !term) return null;
    return importOperation(importRequest(map.id, item?.id, targetId, termId));
  }, [map.id, item, targetId, termId, term]);
  const course = item?.kind === 'COURSE';
  const [uncertain, setUncertain] = useState(false);

  useEffect(() => {
    if (!targetId) return;
    let active = true;
    getRoadmap(token, targetId, onUnauthenticated).then(data => {
      if (!active) return;
      const list = buildBoard(data.terms).years.flatMap(y => y.columns.flat().map(s => s.term))
        .filter(t => t && !t.incomplete);
      setTerms(list);
      if (!list.length) setLoadError('선택할 수 있는 학기가 없습니다.');
    }).catch(e => { if (active) setLoadError(sharingError(e)); });
    return () => { active = false; };
  }, [targetId, token, onUnauthenticated, retry]);

  useEffect(() => {
    if (!operation || saved) return;
    // 응답을 잃은 요청은 이미 카드가 저장됐을 수 있어 중복 검증보다 같은 키로 결과 확인이 우선이다.
    if (operation.pending()) { setUncertain(true); return; }
    if (!course) return;
    const controller = new AbortController();
    const { signal } = controller;
    checkImport({ token, onUnauthenticated, signal }, targetId, termId, item.courseId).then(data => {
      if (!signal.aborted) setCheck(data);
    }).catch(e => { if (!signal.aborted) setLoadError(sharingError(e)); });
    return () => controller.abort();
  }, [operation, saved, course, token, onUnauthenticated, targetId, termId, item]);

  function selectTerm(value) {
    setTermId(value);
    setCheck(null);
    setError('');
    setLoadError('');
    setUncertain(false);
  }

  function selectMap(value) {
    setRecheck(false);
    setTargetId(value);
    setTerms([]);
    selectTerm('');
  }

  const allowed = maps && !owner && operation && (!item || target) && !loadError &&
    (!course || uncertain || canAdd(check));

  async function submit() {
    if (lock.current || (!saved && !allowed)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let result = saved;
    try {
      if (!result) {
        result = await operation.submit(auth);
        setSaved(result);
      }
      await refresh();
    } catch (e) {
      if (e.status === 404 || e.status === 403) setRecheck(true);
      if (result) setError('저장됐지만 목록 또는 가져오기 횟수를 갱신하지 못했습니다.');
      else if (operation.pending()) setUncertain(true);
      else {
        setUncertain(false);
        setError(sharingError(e));
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const action = busy ? '처리 중…' : uncertain ? '같은 요청으로 재시도' : !item ? '비공개로 가져오기'
    : check?.warnings.length ? '주의 확인 후 추가' : '선택한 학기에 추가';
  const destination = item ? targetId : saved?.id;
  const confirmed = saved && (item ? saved.termId === termId && saved.id !== item.id
    : saved.id !== map.id && saved.copiedFromId === map.id && saved.visibility === 'PRIVATE' && saved.isRepresentative === false);
  return <SharingDialog busy={busy} onClose={close}>
    <h2 id="sharing-title">{saved ? '가져오기 완료' : item ? title : '내 로드맵으로 가져오기'}</h2>
    {saved ? <>
      <p role="status">{!confirmed ? '저장 결과를 내 로드맵에서 확인해 주세요.'
        : item ? title + ' · ' + (target?.title || '내 로드맵') + ' / ' + termName(term) + '에 추가했습니다.'
          : saved.title + ' · 비공개 복사본을 만들었습니다. 대표 로드맵은 변경되지 않습니다.'}</p>
      {saved.isRetake && <p>내 이수 내역에 따라 재수강 카드로 추가했습니다.</p>}
      {error && <p role="alert">{error} <button disabled={busy} className="button secondary" onClick={submit}>다시 조회</button></p>}
      <div className="actions">
        <button className="button secondary" onClick={close}>계속 둘러보기</button>
        <Link className="button" to={confirmed ? '/roadmaps/' + destination + '/edit' : '/roadmaps'}>내 로드맵 확인</Link>
      </div>
    </> : <>
      {item ? <>
        <p><span className="badge">{itemLabel(item.kind)}</span> {termName(original)} · 원본 읽기 전용</p>
        {course && <p>{item.courseCode} · {item.credits}학점</p>}
        {choosing && <Target maps={maps} {...{ targetId, termId, terms, selectMap, selectTerm, busy }} />}
        {choosing && targetId && !terms.length && !loadError && <p role="status">학기 조회 중…</p>}
        {course && term && !uncertain && !loadError && (!check ? <p role="status">배치 확인 중…</p> : <>
          {check.blockingIssues.map(issue => <p role="alert" key={issue.code}>{issue.message}</p>)}
          {check.warnings.map((issue, i) => <p className="callout" key={i}>{issue.message}</p>)}
          {canAdd(check) && <p role="status">{check.retake ? '재수강' : '교과'} 카드 배치 가능 · 추가 후 {check.plannedCredits}학점</p>}
        </>)}
      </> : <>
        <strong>{map.title}</strong>
        <p>{map.primaryTrack.name} · {map.secondaryTrack.name}<br />{map.job?.name || '희망 직무 미설정'}</p>
        <p>학기 {map.terms.length}개 · 카드 {map.terms.reduce((n, t) => n + (t.items?.length ?? 0), 0)}개 · 마일스톤 {map.milestones.length}개</p>
        <p className="callout">원본은 유지하고 내 계정에 새 비공개 로드맵을 만듭니다. 완료 표시, 개인 결과 메모와 재수강 표시는 복사하지 않습니다.</p>
      </>}
      {loadError && <p role="alert">{loadError} <button className="button secondary" onClick={() => {
        setLoadError(''); setRetry(n => n + 1);
      }}>다시 확인</button></p>}
      {error && <p role="alert">{error}</p>}
      {uncertain && <p role="alert">저장 여부를 확인할 수 없습니다. 같은 요청으로 다시 확인해 주세요.</p>}
      <div className="actions">
        <button className="button secondary" disabled={busy} onClick={close}>{choosing || !item ? '취소' : '닫기'}</button>
        {item && !choosing ? maps && !owner && (maps.length
          ? <button className="button" onClick={() => setChoosing(true)}>내 로드맵에 추가</button>
          : <Link className="button" to="/tracks/compare">먼저 로드맵 만들기</Link>)
          : <button className="button" disabled={!allowed || busy || recheck} onClick={submit}>
            {action}
          </button>}
      </div>
    </>}
  </SharingDialog>;
}
