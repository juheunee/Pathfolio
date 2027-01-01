import { courseStatus, plannedCourses } from '../courseStatus.js';
import { useCourseHistory } from '../components/CourseStatus.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getMyRoadmaps, getRoadmap, getTracks } from '../api.js';
import { changeFilter, searchCourses, targetRoadmap } from '../courseApi.js';
import { buildBoard } from '../roadmapBoard.js';
import { CATEGORY_LABELS, LIBERAL_AREAS, LIBERAL_LABELS, TERM_LABELS } from '../trackInfo.js';
import PageTitle from '../components/PageTitle.jsx';
import Tip from '../components/Tip.jsx';
import './courses.css';
import { courseSummary, offeredSummary, statusSummary } from '../courseSearch.js';
import CourseDetail from '../components/CourseDetail.jsx';

function useLoad(load, dependencies) {
  const [state, set] = useState({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    set(({ data }) => ({ data }));
    load().then(data => { if (active) set({ data }); })
      .catch(e => { if (active) set({ error: e.message }); });
    return () => { active = false; };
  }, [...dependencies, retry]);
  return { data: state.data, reload: () => setRetry(n => n + 1), notice: state.error && <p role="alert">{state.error}{' '}
    <button className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button></p> };
}

const options = labels => Object.entries(labels).map(([id, name]) => <option key={id} value={id}>{name}</option>);

export function Filters({ filters, change, tracks, compose }) {
  function select(key, label, children) {
    return <label className="field">{label}
      <select value={filters[key] || ''} onChange={e => change(changeFilter(filters, key, e.target.value))}>
        <option value="">전체</option>
        {children}
      </select>
    </label>;
  }
  return <div className="course-filters">
    <label className="field">과목명 또는 과목 코드
      <input type="search" maxLength={50} placeholder="예: 컴퓨터, CTE0001" value={filters.query || ''}
        onCompositionStart={() => compose(true)} onCompositionEnd={() => compose(false)}
        onChange={e => change({ ...filters, query: e.target.value })} />
    </label>
    {select('trackId', '트랙', options(Object.fromEntries(tracks.map(t => [t.id, t.name]))))}
    {select('category', '이수 구분', <>
      <optgroup label="전공">{options(CATEGORY_LABELS)}</optgroup>
      <optgroup label="교양">{options(LIBERAL_LABELS)}</optgroup>
    </>)}
    {select('credits', '학점', options({ 1: '1학점', 2: '2학점', 3: '3학점' }))}
    {select('termCode', '개설 학기', options({ 1: TERM_LABELS[1], 2: TERM_LABELS[2] }))}
    <button type="button" className="button secondary" disabled={!Object.values(filters).some(Boolean)}
      onClick={() => change({})}>초기화</button>
    {filters.category === 'LIBERAL_DISTRIBUTION' &&
      select('liberalArea', '교양 영역', LIBERAL_AREAS.map(area => <option key={area}>{area}</option>))}
  </div>;
}

export function CourseRow({ item, trackId, status, label, selected, onOpen }) {
  const { category, tracks, year } = courseSummary(item, trackId);
  return <tr className="course-row" data-selected={selected}>
    <th scope="row"><button type="button" aria-haspopup="dialog" onClick={onOpen}>{item.name}</button>
      {item.isSample && <span className="badge">예시</span>}<small>{item.code}</small></th>
    <td>{item.credits}</td>
    <td>{category || '-'}</td>
    <td>{tracks || '-'}</td>
    <td>{year || '-'}</td>
    <td>{offeredSummary(item.offeredTerms) || '-'}</td>
    <td>
      {label && <span className="course-state" data-retake={status.retake}>{label}</span>}
      {/* 이미 들었거나 듣는 과목은 이수 상태만 표시 */}
      {status.term && !status.locked && <span className="course-state planned">{status.term} 계획</span>}
    </td>
  </tr>;
}

function CourseDialog({ course, busy, close, children }) {
  const dialog = useRef(null);
  React.useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="course-dialog" aria-label={course.name + ' 상세'} ref={dialog}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    {children}
  </dialog>;
}

export default function Courses({ token, onUnauthenticated }) {
  const auth = useMemo(() => ({ token, onUnauthenticated }), [token, onUnauthenticated]);
  const [params] = useSearchParams();
  const [target, setTarget] = useState(params.get('roadmapId'));
  const [term, setTerm] = useState(params.get('termId') || '');
  const maps = useLoad(() => getMyRoadmaps(token, onUnauthenticated), [auth]);
  const tracks = useLoad(() => getTracks(token, onUnauthenticated), [auth]);
  const roadmapId = targetRoadmap(maps.data?.items, target)?.id || '';
  const map = useLoad(() => roadmapId ? getRoadmap(token, roadmapId, onUnauthenticated) : Promise.resolve(null), [auth, roadmapId]);
  const terms = map.data?.id === roadmapId ? buildBoard(map.data.terms).years
    .flatMap(y => y.columns.flat().map(s => s.term)).filter(t => t && !t.incomplete) : [];
  const termId = terms.find(t => t.id === term)?.id;
  const planned = plannedCourses(terms);
  const { history, loading, notice } = useCourseHistory(token, onUnauthenticated, true);
  const [filters, setFilters] = useState(() => ({ query: params.get('query')?.slice(0, 50) || '' }));
  const [composing, compose] = useState(false);
  const [cursor, setCursor] = useState(null);
  const [retry, setRetry] = useState(0);
  const [results, setResults] = useState({ items: [], loading: true });
  const [course, choose] = useState(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(null);
  const fromEditor = params.has('roadmapId') && params.has('termId');

  function open(next) {
    setAdded(null);
    choose(next);
  }
  // 여러 과목을 이어서 담도록 검색 화면을 유지하고 아래쪽에 결과 표시
  function showAdded({ termId: id }) {
    const { planYear, termCode } = terms.find(t => t.id === id);
    setAdded({ name: course.name, term: planYear + '학년 ' + TERM_LABELS[termCode], roadmapId, termId: id });
    choose(null);
    map.reload();
  }
  function change(next) {
    open(null);
    setFilters(next);
    setCursor(null);
    setResults({ items: [], loading: true });
  }

  useEffect(() => {
    if (composing) return;
    const controller = new AbortController();
    const { signal } = controller;
    setResults(prev => ({ ...prev, loading: true, error: null }));
    const timer = setTimeout(async () => {
      try {
        const page = await searchCourses(auth, filters, cursor, signal);
        if (!Array.isArray(page?.items)) throw new Error('검색 응답을 확인해 주세요.');
        if (!signal.aborted) setResults(prev => {
          const rows = cursor ? [...prev.items, ...page.items] : page.items;
          return { items: [...new Map(rows.map(c => [c.id, c])).values()], next: page.nextCursor, total: page.totalCount };
        });
      } catch (e) {
        if (!signal.aborted) setResults(prev => ({ ...prev, loading: false, error: e.message }));
      }
    }, cursor ? 0 : 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [auth, composing, filters, cursor, retry]);

  const close = () => choose(null);
  return <div className="course-browser">
    {fromEditor && roadmapId === params.get('roadmapId') &&
      <Link className="cm-back" to={'/roadmaps/' + roadmapId + '/edit'}>← 로드맵 편집</Link>}
    <PageTitle title="교과목 검색" />
    <fieldset disabled={busy} aria-label="검색 조건">
      <Filters {...{ filters, change, compose }} tracks={tracks.data?.items || []} />
    </fieldset>
    {tracks.notice}{maps.notice}{map.notice}{notice}
    <h2>과목 <span aria-live="polite">{results.total != null && results.total + '개'}</span></h2>
    {results.items.length > 0 && <table aria-label="교과목 검색 결과">
      <thead><tr>
        <th>과목명</th><th>학점</th>
        <th><Tip text="졸업 학점 중 어디에 채워지는 과목인지 나타내요.">이수 구분</Tip></th>
        <th><Tip text="이 과목을 전공으로 인정하는 트랙이에요. 선택필수교양은 교양 영역이 나와요.">인정 트랙</Tip></th>
        <th>권장 학년</th>
        <th><Tip text="지금까지 열린 학기예요. 앞으로도 열린다는 보장은 없어요. '-'는 개설 기록이 없는 과목이에요.">개설 학기</Tip></th>
        <th>이수 상태</th>
      </tr></thead>
      <tbody>{results.items.map(item => {
        const status = courseStatus(item, history, planned);
        return <CourseRow key={item.id} item={item} trackId={filters.trackId} status={status} selected={course?.id === item.id}
          label={statusSummary(status, history, loading)} onOpen={() => open(item)} />;
      })}</tbody>
    </table>}
    {results.loading ? <p role="status">불러오는 중…</p> : results.error ? <p role="alert">{results.error}{' '}
      <button className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button></p>
      : results.next ? <button className="button secondary course-more" onClick={() => setCursor(results.next)}>더 보기</button>
      : !results.items.length && <p role="status" className="panel course-empty">조건에 맞는 과목이 없어요.</p>}
    {course && <CourseDialog {...{ course, busy, close }}>
      {maps.notice}{map.notice}{notice}
      <CourseDetail key={course.id} status={courseStatus(course, history, planned)}
        target={{ maps: maps.data?.items, terms, setMap(id) { setTarget(id); setTerm(''); }, setTerm }}
        {...{ loading, course, auth, roadmapId, termId, busy, setBusy, close }}
        onAdded={fromEditor ? undefined : showAdded} />
    </CourseDialog>}
    <div role="status" className="course-added">{added && <p>
      <span>{added.term}에 <b>{added.name}</b> 과목을 추가했어요.</span>
      <Link to={'/roadmaps/' + added.roadmapId + '/edit'} state={{ focusTerm: added.termId }}>로드맵 보기</Link>
      <button type="button" className="close" aria-label="알림 닫기" onClick={() => setAdded(null)}>×</button>
    </p>}</div>
  </div>;
}
