import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CATEGORY_LABELS, offeredText, TERM_LABELS } from '../trackInfo.js';
import { canAdd, coursePlacement } from '../courseApi.js';

export function CourseInfo({ course }) {
  const record = course.myRecord;
  return <>
    <p>{course.code} · {course.credits}학점 {course.isSample && <span className="badge">sample</span>}</p>
    <p>{course.recognitions.map(r => r.trackName + ' · ' + CATEGORY_LABELS[r.category]).join(' / ') || '인정 정보 없음'}</p>
    <p>개설 자료 · {offeredText(course.offeredTerms)} {course.offeredTerms.some(o => o.isSample) && '(sample)'}</p>
    <p>{!record ? '이수 기록 없음' : record.gradeLetter == null ? '수강 중' :
      `최근 기록 · ${record.takenYear}년 ${TERM_LABELS[record.termCode]} · ${record.gradeLetter} · 취득 ${record.earnedCredits}학점`}</p>
  </>;
}

function Placement({ auth, roadmapId, placement, busy, setBusy }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    coursePlacement(auth, roadmapId, placement).then(data => {
      if (active) setResult(data);
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [auth, roadmapId, placement, attempt]);

  async function save() {
    if (lock.current || !canAdd(result)) return;
    lock.current = true;
    setBusy(true);
    try {
      await coursePlacement(auth, roadmapId, placement, true);
      navigate('/roadmaps/' + roadmapId + '/edit', { replace: true, state: { courseSaved: true } });
    } catch (e) {
      lock.current = false;
      setBusy(false);
      setResult(null);
      const issues = e.details?.blockingIssues?.map(i => i.message).join(' ');
      setError(([409, 422].includes(e.status) ? '추가 불가 · ' : '저장 확인 필요 · ') + (issues || e.message));
    }
  }

  return <>
    {error ? <p role="alert">{error} <button className="button secondary" onClick={() => {
      setError(''); setAttempt(n => n + 1);
    }}>다시 검증</button></p> : !result ? <p role="status">배치 확인 중…</p> : <>
      {result.blockingIssues.map(i => <p role="alert" className="form-error" key={i.code}>{i.message}</p>)}
      {result.warnings.map((i, index) => <p className="callout" key={i.code + index}>주의 · {i.message}</p>)}
      {canAdd(result) && <p role="status">배치 가능 · 추가 후 계획 {result.plannedCredits}학점</p>}
    </>}
    <button className="button" disabled={busy || !canAdd(result)} onClick={save}>
      {busy ? '저장 중…' : result?.warnings.length ? '주의 사항 확인 후 추가' : '계획에 추가'}
    </button>
  </>;
}

export default function CourseDetail({ course, auth, roadmapId, termId, close, busy, setBusy }) {
  const [isRetake, setRetake] = useState(false);
  const heading = useRef(null);
  useEffect(() => { heading.current.focus(); }, []);
  const placement = React.useMemo(() => ({ termId, courseId: course.id, isRetake }), [termId, course.id, isRetake]);
  return <aside className="panel detail" onKeyDown={e => { if (e.key === 'Escape' && !busy) close(); }}>
    <div className="split">
      <h2 ref={heading} tabIndex={-1}>{course.name}</h2>
      <button className="close" disabled={busy} aria-label="상세 닫기" onClick={close}>×</button>
    </div>
    <CourseInfo course={course} />
    {course.sourceNote && <p>{course.sourceNote}</p>}
    {course.myRecord && <label><input type="checkbox" disabled={busy} checked={isRetake}
      onChange={e => setRetake(e.target.checked)} /> 재수강으로 신청</label>}
    {termId ? <Placement key={[roadmapId, termId, isRetake].join('-')} {...{ auth, roadmapId, placement, busy, setBusy }} />
      : <p className="callout">위에서 대상 로드맵과 학기를 선택해 주세요.</p>}
  </aside>;
}
