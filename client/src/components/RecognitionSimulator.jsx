import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { status, unit, verdictBadge, WITH_PLAN_HELP } from '../graduation.js';
import { recognitionHeadline, simulateRecognition, trackColumns } from '../recognition.js';
import { CATEGORY_LABELS } from '../trackInfo.js';
import Tip from './Tip.jsx';

// 인정 트랙 바꿔 보기(RESULT-01). 이수한 과목을 다른 트랙으로 옮겼다고 가정해 계산만 하고 저장하지 않음
// 근거: 학업이수가이드 40쪽(선택 트랙 간 상호 전공과목 변경신청)
export default function RecognitionSimulator({ roadmapId, token, onUnauthenticated }) {
  const [movedIds, setMovedIds] = useState([]);
  const [courses, setCourses] = useState([]);
  const [state, setState] = useState({ loading: true });
  const [retry, setRetry] = useState(0);
  const board = useRef(null);
  const focusId = useRef(null);
  const result = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState(s => ({ ...s, loading: true, error: null }));
    const moves = courses.filter(c => movedIds.includes(c.courseId)).map(c => ({ courseId: c.courseId, trackId: c.to.trackId }));
    simulateRecognition({ token, onUnauthenticated }, roadmapId, moves, signal).then(data => {
      if (signal.aborted) return;
      if (!moves.length) setCourses(data.courses);
      setState({ data, moved: movedIds });
    }).catch(error => {
      if (!signal.aborted && error.status !== 401) setState(s => ({ data: s.data, moved: [], error }));
    });
    return () => controller.abort();
    // courses 는 처음 응답에서만 채우므로 다시 계산할 조건에서 뺌
  }, [roadmapId, token, onUnauthenticated, movedIds, retry]);

  // 옮긴 과목은 다른 칸으로 가므로 키보드 위치도 그 과목의 버튼으로 옮김
  useEffect(() => {
    if (focusId.current == null) return;
    board.current?.querySelector(`[data-course="${focusId.current}"] button`)?.focus({ preventScroll: true });
    focusId.current = null;
  }, [movedIds]);

  // 결과는 과목 목록 위에 생기므로, 아래쪽 과목을 옮겨도 결론과 자동 배정 안내가 보이게 화면을 맞춤
  useEffect(() => {
    if (!state.moved?.length) return;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    result.current?.scrollIntoView({ block: 'nearest', behavior });
  }, [state.moved]);

  const { data, moved, error, loading } = state;
  if (!courses.length && !error) return null;
  const toggle = id => {
    focusId.current = id;
    setMovedIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));
  };
  const tracks = data?.tracks;
  const trackName = id => tracks.find(t => t.id === id)?.name;

  return <details className="panel grad-move">
    <summary>인정 트랙 바꿔 보기</summary>
    <div className="split">
      <p>전공과목의 학점은 한 트랙(인정 트랙)에만 더해져요. 두 트랙이 모두 인정하는 과목을 옮기면 졸업 요건이 어떻게 달라지는지 계산해 볼 수 있어요.</p>
      {movedIds.length > 0 && <button className="button secondary" onClick={() => setMovedIds([])}>모두 되돌리기</button>}
    </div>
    {error && <p role="alert" className="split form-error">{error.message}
      <button className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button></p>}
    <div className="grad-move-live" ref={result} aria-live="polite" aria-busy={Boolean(loading)}>
      {data && moved.length > 0 && <Result data={data} trackName={trackName} />}
    </div>
    {tracks && <div className="grad-pair" ref={board}>
      {trackColumns({ tracks, courses }, movedIds).map(track => <section key={track.id}>
        <h3>{track.name}</h3>
        <ul>{track.courses.map(c => {
          const now = c.moved ? c.to : c.from;
          const next = c.moved ? c.from : c.to;
          return <li key={c.courseId} data-course={c.courseId} data-moved={c.moved || undefined}>
            <span><strong>{c.name}</strong>
              {c.status === 'IN_PROGRESS' && <span className="badge amber">수강 중</span>}
              <small>{c.credits}학점, {CATEGORY_LABELS[now.category]}
                {!c.moved && next.category !== now.category && <> (옮기면 {CATEGORY_LABELS[next.category]})</>}</small></span>
            <button className="button secondary" aria-label={`${c.name} ${c.moved ? '되돌리기' : trackName(next.trackId) + '으로 옮기기'}`}
              onClick={() => toggle(c.courseId)}>{c.moved ? '되돌리기' : '옮기기'}</button>
          </li>;
        })}</ul>
        {!track.courses.length && <p>옮길 수 있는 과목이 없어요.</p>}
      </section>)}
    </div>}
    <div className="callout"><strong>실제 변경은 학교에 신청해야 해요</strong>
      <p>이수한 과목: 종합정보시스템 &gt; 성적 &gt; 성적조회(누적)</p>
      <p>수강 중인 과목: 종합정보시스템 &gt; 교무 &gt; 수강신청서</p>
      <p>옮긴 뒤의 전공필수, 전공선택 구분은 학교에서 최종 확인해 주세요.</p>
    </div>
  </details>;
}

const Pair = ({ before, after, unitText }) => (before === after ? <>{before}{unitText}</> : <>{before} → <b>{after}{unitText}</b></>);

function Result({ data, trackName }) {
  const { before, after, changes, reassigned, basis, roadmapId } = data;
  const from = verdictBadge(before, basis);
  const to = verdictBadge(after, basis);
  return <div className="grad-move-result">
    <h3>{basis ? recognitionHeadline(data) : '입학년도에 맞는 기준이 없어 판단을 보류해요'}</h3>
    {from.label !== to.label && <p className="grad-verdict"><span className="grad-badge" data-tone={from.tone}>{from.label}</span>
      <span aria-label="옮긴 뒤">→</span><span className="grad-badge" data-tone={to.tone}>{to.label}</span></p>}
    {reassigned.length > 0 && <div className="grad-auto">
      <strong>직접 옮기지 않은 계획 과목 {reassigned.length}개의 트랙도 자동으로 바뀌었어요</strong>
      <ul>{reassigned.map(r => <li key={r.itemId}><b>{r.name}</b> {trackName(r.fromTrackId)} → {trackName(r.toTrackId)}</li>)}</ul>
      <p>인정 트랙을 고르지 않은 계획 과목은 부족한 트랙에 자동으로 배정해요.
        직접 고르면 바뀌지 않아요. <Link to={'/roadmaps/' + roadmapId + '/edit'}>로드맵에서 고르기</Link></p>
    </div>}
    {changes.length > 0 && <div className="grad-rows grad-scroll"><table aria-label="과목을 옮기면 달라지는 졸업 요건">
      <thead><tr><th>달라지는 요건</th><th>필요 기준</th><th>현재</th>
        <th><Tip text={WITH_PLAN_HELP}>계획 반영</Tip></th><th>옮긴 뒤 상태</th></tr></thead>
      <tbody>{changes.map(c => {
        const text = status(c.after.actual >= c.required, c.after.withPlan >= c.required);
        return <tr key={c.key} data-key={c.key}><th scope="row">{c.label}</th><td>{c.required}{unit(c.key)}</td>
          <td><Pair before={c.before.actual} after={c.after.actual} unitText={unit(c.key)} /></td>
          <td><Pair before={c.before.withPlan} after={c.after.withPlan} unitText={unit(c.key)} /></td>
          <td><span className="grad-tag" data-state={text}>{text}</span></td></tr>;
      })}</tbody>
    </table></div>}
  </div>;
}
