import CourseStatus from './CourseStatus.jsx';
import RecognizedTrackSelect from './RecognizedTrackSelect.jsx';
import { allowsRetake } from '../courseStatus.js';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LIBERAL_LABELS, offeredText, recognitionGroups, TERM_LABELS } from '../trackInfo.js';
import { canAdd, coursePlacement } from '../courseApi.js';
import { withoutPages } from '../sourceText.js';

export function CourseInfo({ course, status }) {
  const record = course.myRecord;
  const { year, groups } = recognitionGroups(course.recognitions);
  const liberal = LIBERAL_LABELS[course.liberalCategory];
  const rows = [
    ...groups.map(g => [g.label, g.tracks]),
    course.liberalArea ? [liberal, course.liberalArea] : ['이수 구분', liberal || (!groups.length && '정보 없음')],
    ['권장 학년', year?.replace(' 권장', '')],
    ['개설 학기', offeredText(course.offeredTerms).replace(/ 개설( 기록)?/, '') + (course.offeredTerms.some(o => o.isSample) ? ' (예시)' : '')],
    ['이수 기록', record && (record.gradeLetter == null ? '성적 확정 전'
      : `${record.takenYear}년 ${TERM_LABELS[record.termCode]}, ${record.gradeLetter}`)],
    ['출처', withoutPages(course.sourceNote)],
  ].filter(([label, value]) => label && value);
  return <>
    <p className="course-meta">{course.code}, {course.credits}학점 {course.isSample && <span className="badge">예시</span>}
      <CourseStatus status={status} /></p>
    <dl className="course-info">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </>;
}

// 과목을 넣을 로드맵과 학기 선택. 이미 넣은 로드맵(planned)이면 다른 로드맵만 고를 수 있음
function Target({ maps = [], terms, setMap, setTerm, roadmapId, termId, disabled, planned }) {
  return <div className="course-target">
    <label className="field">로드맵
      <select value={roadmapId} disabled={disabled || !maps.length} onChange={e => setMap(e.target.value)}>
        {maps.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
      </select>
    </label>
    {!planned && <label className="field">학기
      <select value={termId || ''} disabled={disabled || !terms.length} onChange={e => setTerm(e.target.value)}>
        <option value="">학기 선택</option>
        {terms.map(t => <option key={t.id} value={t.id}>{t.planYear}학년 {TERM_LABELS[t.termCode]}</option>)}
      </select>
    </label>}
  </div>;
}

function Placement({ auth, roadmapId, placement, busy, setBusy, switchRetake, onAdded }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [trackId, setTrackId] = useState('');
  const lock = useRef(false);
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    coursePlacement(auth, roadmapId, placement).then(data => {
      if (!active) return;
      if (!placement.isRetake && allowsRetake(data)) switchRetake(true);
      else setResult(data);
    }).catch(e => {
      if (!active) return;
      if (!placement.isRetake && allowsRetake(e.details)) switchRetake(true);
      else setError(e.message);
    });
    return () => { active = false; };
  }, [auth, roadmapId, placement, attempt, switchRetake]);

  async function save() {
    if (lock.current || !canAdd(result)) return;
    lock.current = true;
    setBusy(true);
    try {
      await coursePlacement(auth, roadmapId, { ...placement, recognizedTrackId: trackId }, true);
      if (onAdded) {
        lock.current = false;
        setBusy(false);
        onAdded({ roadmapId, termId: placement.termId });
        return;
      }
      navigate('/roadmaps/' + roadmapId + '/edit', { replace: true, state: { courseSaved: true, focusTerm: placement.termId } });
    } catch (e) {
      lock.current = false;
      setBusy(false);
      setResult(null);
      if (!placement.isRetake && allowsRetake(e.details)) return switchRetake(true);
      const issues = e.details?.blockingIssues?.map(i => i.message).join(' ');
      setError((e.code === 'NETWORK_ERROR' ? '추가됐는지 내 로드맵에서 확인해 주세요. ' : '') + (issues || e.message));
    }
  }

  return <>
    {error ? <p role="alert">{error} <button className="button secondary" onClick={() => {
      setError(''); setAttempt(n => n + 1);
    }}>다시 시도</button></p> : !result ? <p role="status">추가할 수 있는지 확인하는 중…</p> : <>
      {result.blockingIssues.map(i => <p role="alert" className="form-error" key={i.code}>{i.message}</p>)}
      {result.warnings.map((i, index) => <p className="callout" key={i.code + index}>{i.message}</p>)}
      {canAdd(result) && <RecognizedTrackSelect tracks={result.selectableTracks} value={trackId} disabled={busy} onChange={setTrackId} />}
      {canAdd(result) && <p role="status">추가하면 이 학기 계획은 {result.plannedCredits}학점이에요.</p>}
    </>}
    <button className="button" disabled={busy || !canAdd(result)} onClick={save}>
      {busy ? '추가하는 중…' : placement.isRetake ? '재수강 계획에 추가' : '계획에 추가'}
    </button>
  </>;
}

export default function CourseDetail({ status, loading, course, auth, roadmapId, termId, close, busy, setBusy, onAdded, target }) {
  const [serverRetake, setRetake] = useState(false);
  const isRetake = status.retake || serverRetake;
  const heading = useRef(null);
  useEffect(() => { heading.current.focus(); }, []);
  const placement = React.useMemo(() => ({ termId, courseId: course.id, isRetake }), [termId, course.id, isRetake]);
  return <aside className="panel detail" onKeyDown={e => { if (e.key === 'Escape' && !busy) close(); }}>
    <div className="split">
      <h2 ref={heading} tabIndex={-1}>{course.name}</h2>
      <button className="close" disabled={busy} aria-label="상세 닫기" onClick={close}>×</button>
    </div>
    <CourseInfo course={course} status={status} />
    {loading ? <p role="status">이수 기록을 확인하는 중…</p> : <>
      {/* 이미 이수한 과목은 어느 로드맵에도 추가할 수 없어 선택 칸 생략 */}
      {(!status.reason || (status.term && !status.locked)) && (target.maps?.length === 0
        ? <p>추가할 로드맵이 없어요. <Link to="/roadmaps?new=1">로드맵 만들기</Link></p>
        : <Target {...target} {...{ roadmapId, termId }} planned={!!status.reason} disabled={busy} />)}
      {status.reason && <p className="callout">{status.reason}</p>}
      {!status.reason && target.maps?.length !== 0 && (termId
        ? <Placement switchRetake={setRetake} key={[roadmapId, termId, isRetake].join('-')} {...{ auth, roadmapId, placement, busy, setBusy, onAdded }} />
        : <button className="button" disabled>{isRetake ? '재수강 계획에 추가' : '계획에 추가'}</button>)}
    </>}
  </aside>;
}
