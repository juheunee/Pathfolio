import CourseStatus from './CourseStatus.jsx';
import RecognizedTrackSelect from './RecognizedTrackSelect.jsx';
import { allowsRetake } from '../courseStatus.js';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { LIBERAL_LABELS, offeredText, recognitionGroups, TERM_LABELS } from '../trackInfo.js';
import { canAdd, coursePlacement } from '../courseApi.js';
import { withoutPages } from '../sourceText.js';

export function CourseInfo({ course, status }) {
  const record = course.myRecord;
  const { year, groups } = recognitionGroups(course.recognitions);
  const liberal = [LIBERAL_LABELS[course.liberalCategory], course.liberalArea].filter(Boolean).join(' / ');
  return <>
    <p>{[course.code, course.credits + '학점', year].filter(Boolean).join(' / ')} {course.isSample && <span className="badge">예시</span>}</p>
    {groups.map(g => <p key={g.label}><b>{g.label}</b> {g.tracks}</p>)}
    {liberal && <p>{liberal}</p>}
    {!groups.length && !liberal && <p>인정 정보 없음</p>}
    <p>{course.offeredTerms.length ? offeredText(course.offeredTerms) : '개설 학기 확인 필요'} {course.offeredTerms.some(o => o.isSample) && '(예시)'}</p>
    <p><CourseStatus status={status} />{!record ? '이수 기록 없음' : record.gradeLetter == null ? '성적 미확정' :
      `${record.takenYear}년 ${TERM_LABELS[record.termCode]} / ${record.gradeLetter} / ${record.earnedCredits}학점 취득`}</p>
  </>;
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
      setError(([409, 422].includes(e.status) ? '추가 불가 · ' : '저장 확인 필요 · ') + (issues || e.message));
    }
  }

  return <>
    {error ? <p role="alert">{error} <button className="button secondary" onClick={() => {
      setError(''); setAttempt(n => n + 1);
    }}>다시 검증</button></p> : !result ? <p role="status">배치 확인 중…</p> : <>
      {result.blockingIssues.map(i => <p role="alert" className="form-error" key={i.code}>{i.message}</p>)}
      {result.warnings.map((i, index) => <p className="callout" key={i.code + index}>주의 · {i.message}</p>)}
      {canAdd(result) && <RecognizedTrackSelect tracks={result.selectableTracks} value={trackId} disabled={busy} onChange={setTrackId} />}
      {canAdd(result) && <p role="status">배치 가능 · 추가 후 계획 {result.plannedCredits}학점</p>}
    </>}
    <button className="button" disabled={busy || !canAdd(result)} onClick={save}>
      {busy ? '저장 중…' : (result?.warnings.length ? '주의 사항 확인 후 ' : '') +
        (placement.isRetake ? '재수강 계획에 추가' : '계획에 추가')}
    </button>
  </>;
}

export default function CourseDetail({ status, loading, course, auth, roadmapId, termId, close, busy, setBusy, onAdded }) {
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
    {withoutPages(course.sourceNote) && <p>{withoutPages(course.sourceNote)}</p>}
    {loading ? <p role="status">이수 상태 확인 중…</p> : status.reason ? <>
      <p id="course-restriction" className="callout">{status.reason}</p>
      <button className="button" disabled aria-describedby="course-restriction">계획에 추가</button>
    </> : <>
      {isRetake && <p className="callout">재수강 가능한 과목입니다. 재수강 계획으로 추가합니다.</p>}
      {termId ? <Placement switchRetake={setRetake} key={[roadmapId, termId, isRetake].join('-')} {...{ auth, roadmapId, placement, busy, setBusy, onAdded }} />
        : <p className="callout">위에서 대상 로드맵과 학기를 선택해 주세요.</p>}
    </>}
  </aside>;
}
