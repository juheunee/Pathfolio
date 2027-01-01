import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getRoadmap } from '../api.js';
import { canAdd, targetRoadmap } from '../courseApi.js';
import { buildBoard, itemLabel } from '../roadmapBoard.js';
import { extraTerms } from '../roadmapPlans.js';
import { TERM_LABELS } from '../trackInfo.js';
import { checkImport, importOperation, importRequest, sharingError } from '../sharing.js';
import SharingDialog from './SharingDialog.jsx';
import Tip from './Tip.jsx';

const termName = t => t.planYear + '학년 ' + (extraTerms[t.termCode] || TERM_LABELS[t.termCode]);

function Target({ maps, targetId, termId, selectMap, selectTerm, terms, busy }) {
  return <>
    <label className="field">로드맵
      <select disabled={busy} value={targetId} onChange={e => selectMap(e.target.value)}>
        {maps.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
      </select>
    </label>
    <label className="field">학기
      <select disabled={busy || !terms.length} value={termId} onChange={e => selectTerm(e.target.value)}>
        <option value="">학기 선택</option>
        {terms.map(t => <option key={t.id} value={t.id}>{termName(t)}</option>)}
      </select>
    </label>
  </>;
}

export default function ImportDialog({ map, selection, maps, auth, refresh, onClose }) {
  const { item, title } = selection;
  const [chosen, setTargetId] = useState(null);
  const targetId = item ? targetRoadmap(maps, chosen)?.id ?? '' : '';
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
      if (!list.length) setLoadError('고를 수 있는 학기가 없어요.');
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
      if (result) setError('가져왔지만 화면을 새로 고치지 못했어요.');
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

  const action = busy ? '가져오는 중…' : uncertain ? '다시 시도' : '가져오기';
  const destination = item ? targetId : saved?.id;
  const confirmed = saved && (item ? saved.termId === termId && saved.id !== item.id
    : saved.id !== map.id && saved.copiedFromId === map.id && saved.visibility === 'PRIVATE' && saved.isRepresentative === false);
  return <SharingDialog busy={busy} onClose={close}>
    <h2 id="sharing-title">{saved ? '가져왔어요' : item ? title
      : <Tip text="완료 표시, 메모, 재수강 표시는 가져오지 않아요.">로드맵 전체 가져오기</Tip>}</h2>
    {saved ? <>
      <p role="status">{!confirmed ? '가져온 결과를 내 로드맵에서 확인해 주세요.'
        : item ? <><b>{target?.title || '내 로드맵'}</b>의 {termName(term)}에 추가했어요.</>
          : <><b>{saved.title}</b><br />내 로드맵에 비공개로 복사했어요.</>}</p>
      {saved.isRetake && <p>이미 이수한 과목이라 재수강으로 추가했어요.</p>}
      {error && <p role="alert">{error} <button disabled={busy} className="button secondary" onClick={submit}>다시 시도</button></p>}
      <div className="actions">
        <button className="button secondary" onClick={close}>계속 둘러보기</button>
        <Link className="button" to={confirmed ? '/roadmaps/' + destination + '/edit' : '/roadmaps'}>로드맵 보기</Link>
      </div>
    </> : <>
      {item ? <>
        <p><span className="badge">{itemLabel(item.kind)}</span>{course && ` ${item.courseCode}, ${item.credits}학점`}</p>
        {maps && !owner && (maps.length ? <Target maps={maps} {...{ targetId, termId, terms, selectMap, selectTerm, busy }} />
          : <p>추가할 로드맵이 없어요.</p>)}
        {course && term && !uncertain && !loadError && (!check ? <p role="status">추가할 수 있는지 확인하는 중…</p> : <>
          {check.blockingIssues.map(issue => <p role="alert" key={issue.code}>{issue.message}</p>)}
          {check.warnings.map((issue, i) => <p className="callout" key={i}>{issue.message}</p>)}
          {canAdd(check) && <p role="status">{check.retake && '재수강으로 '}추가하면 이 학기 계획은 {check.plannedCredits}학점이에요.</p>}
        </>)}
      </> : <p><b>{map.title}</b><br />내 로드맵에 비공개로 복사돼요. 원본은 바뀌지 않아요.</p>}
      {loadError && <p role="alert">{loadError} <button className="button secondary" onClick={() => {
        setLoadError(''); setRetry(n => n + 1);
      }}>다시 시도</button></p>}
      {error && <p role="alert">{error}</p>}
      {uncertain && <p role="alert">가져왔는지 확인하지 못했어요. 다시 시도해도 두 번 추가되지 않아요.</p>}
      <div className="actions">
        <button className="button secondary" disabled={busy} onClick={close}>{item && (!maps || owner) ? '닫기' : '취소'}</button>
        {item && maps && !maps.length ? <Link className="button" to="/roadmaps?new=1">로드맵 만들기</Link>
          : !(item && (!maps || owner)) && <button className="button" disabled={!allowed || busy || recheck} onClick={submit}>{action}</button>}
      </div>
    </>}
  </SharingDialog>;
}
