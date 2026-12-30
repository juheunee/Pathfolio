import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getMyRoadmaps, getRoadmap } from '../api.js';
import { findExactCourseByTag } from '../communityCourseTags.js';
import { courseStatus, plannedCourses } from '../courseStatus.js';
import { buildBoard } from '../roadmapBoard.js';
import { TERM_LABELS } from '../trackInfo.js';
import CourseDetail from './CourseDetail.jsx';
import { useCourseHistory } from './CourseStatus.jsx';
import '../pages/courses.css';

function useAsync(load, deps) {
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState({ loading: true });
    load(controller.signal).then(data => {
      if (active && !controller.signal.aborted) setState({ data, loading: false });
    }).catch(error => {
      if (active && !controller.signal.aborted && error?.status !== 401) {
        setState({ error: error?.message || '정보를 불러오지 못했습니다.', loading: false });
      }
    });
    return () => { active = false; controller.abort(); };
  }, [...deps, attempt]);
  return { ...state, reload: () => setAttempt(n => n + 1) };
}

export default function CourseTagDialog({ tag, auth, close }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    const node = dialog.current;
    const trigger = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      trigger?.focus({ preventScroll: true });
    };
  }, []);

  return <dialog className="course-dialog cm-course-dialog" ref={dialog}
    aria-label={`${tag.name} 교과목 상세`}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <CourseTagDialogBody key={`${auth.token}:${tag.id}`} tag={tag} auth={auth}
      busy={busy} setBusy={setBusy} close={close} />
  </dialog>;
}

function CourseTagDialogBody({ tag, auth, busy, setBusy, close }) {
  const credentials = useMemo(() => ({ token: auth.token, onUnauthenticated: auth.onUnauthenticated }),
    [auth.token, auth.onUnauthenticated]);
  const [target, setTarget] = useState(null);
  const [term, setTerm] = useState('');
  const [added, setAdded] = useState(null);

  const courseState = useAsync(signal => findExactCourseByTag(credentials, tag, signal), [credentials, tag.id, tag.code, tag.name]);
  const maps = useAsync(() => getMyRoadmaps(credentials.token, credentials.onUnauthenticated), [credentials]);
  const mapItems = maps.data?.items ?? [];
  const roadmapId = target !== null
    ? (mapItems.find(m => m.id === target)?.id || '')
    : (mapItems.length === 1 ? mapItems[0].id : '');
  const map = useAsync(
    () => (roadmapId ? getRoadmap(credentials.token, roadmapId, credentials.onUnauthenticated) : Promise.resolve(null)),
    [credentials, roadmapId],
  );
  const terms = map.data?.id === roadmapId ? buildBoard(map.data.terms).years
    .flatMap(y => y.columns.flat().map(s => s.term)).filter(t => t && !t.incomplete) : [];
  const termId = terms.find(t => t.id === term)?.id || '';
  const planned = plannedCourses(terms);
  const { history, loading: historyLoading, notice: historyNotice } = useCourseHistory(
    credentials.token, credentials.onUnauthenticated, true,
  );

  function handleAdded({ roadmapId: savedMapId, termId: savedTermId }) {
    const savedMap = mapItems.find(m => m.id === savedMapId);
    const savedTerm = terms.find(t => t.id === savedTermId);
    setAdded({
      roadmapId: savedMapId,
      termId: savedTermId,
      roadmapTitle: savedMap?.title || '선택한 로드맵',
      termLabel: savedTerm ? `${savedTerm.planYear}학년 ${TERM_LABELS[savedTerm.termCode]}` : '선택한 학기',
    });
    map.reload();
  }

  const course = courseState.data;
  const status = course ? courseStatus(course, history, planned) : null;

  return <>
    <fieldset disabled={busy} aria-label="내 로드맵에 추가할 대상 선택">
      <div className="course-target">
        <label className="field">대상 로드맵
          <select value={roadmapId} disabled={maps.loading || mapItems.length === 0}
            onChange={e => { setTarget(e.target.value); setTerm(''); setAdded(null); }}>
            <option value="">로드맵 선택</option>
            {mapItems.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </label>
        <label className="field">대상 학기
          <select value={termId} disabled={!terms.length}
            onChange={e => { setTerm(e.target.value); setAdded(null); }}>
            <option value="">학기 선택</option>
            {terms.map(t => <option key={t.id} value={t.id}>{t.planYear}학년 {TERM_LABELS[t.termCode]}</option>)}
          </select>
        </label>
        {maps.data && mapItems.length === 0 && <Link to="/roadmaps" onClick={close}>먼저 로드맵을 만들어 주세요.</Link>}
        {roadmapId && !busy && <Link to={`/roadmaps/${roadmapId}/edit`} onClick={close}>로드맵 보기</Link>}
      </div>
    </fieldset>
    {maps.error && <p role="alert" className="cm-dialog-notice">{maps.error}{' '}
      <button type="button" className="button secondary" onClick={maps.reload}>다시 시도</button></p>}
    {map.error && <p role="alert" className="cm-dialog-notice">{map.error}{' '}
      <button type="button" className="button secondary" onClick={map.reload}>다시 시도</button></p>}
    {historyNotice}
    {added && <div role="status" className="callout cm-added-callout">
      <p><strong>{added.roadmapTitle}</strong>의 {added.termLabel} 계획에 추가했어요.</p>
      <div className="actions">
        <Link className="button" to={`/roadmaps/${added.roadmapId}/edit`}
          state={{ courseSaved: true, focusTerm: added.termId }}>로드맵에서 보기</Link>
        <button type="button" className="button secondary" onClick={close}>게시글로 돌아가기</button>
      </div>
    </div>}
    {courseState.loading ? <div className="panel detail">
      <div className="split">
        <h2>{tag.name}</h2>
        <button type="button" className="close" aria-label="상세 닫기" onClick={close}>×</button>
      </div>
      <p role="status">교과목 상세 정보를 불러오는 중…</p>
    </div> : courseState.error ? <div className="panel detail">
      <div className="split">
        <h2>{tag.name}</h2>
        <button type="button" className="close" aria-label="상세 닫기" onClick={close}>×</button>
      </div>
      <p role="alert" className="form-error">{courseState.error}</p>
      <div className="actions">
        <button type="button" className="button secondary" onClick={courseState.reload}>다시 시도</button>
        <button type="button" className="button secondary" onClick={close}>닫기</button>
      </div>
    </div> : !course ? <div className="panel detail">
      <div className="split">
        <h2>{tag.name}</h2>
        <button type="button" className="close" aria-label="상세 닫기" onClick={close}>×</button>
      </div>
      <p>{[tag.code, Number.isFinite(tag.credits) ? `${tag.credits}학점` : null].filter(Boolean).join(' · ')}</p>
      <p role="alert">해당 교과목의 상세 정보를 찾을 수 없습니다.</p>
      <div className="actions">
        <button type="button" className="button secondary" onClick={close}>닫기</button>
      </div>
    </div> : <CourseDetail key={course.id} status={status} loading={historyLoading}
      course={course} auth={credentials} roadmapId={roadmapId} termId={termId}
      busy={busy} setBusy={setBusy} close={close} onAdded={handleAdded} />}
  </>;
}
