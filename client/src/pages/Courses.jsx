import { courseStatus, plannedCourses } from '../courseStatus.js';
import { useCourseHistory } from '../components/CourseStatus.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getMyRoadmaps, getRoadmap, getTracks } from '../api.js';
import { changeFilter, searchCourses } from '../courseApi.js';
import { buildBoard } from '../roadmapBoard.js';
import { CATEGORY_LABELS, LIBERAL_AREAS, LIBERAL_LABELS, TERM_LABELS } from '../trackInfo.js';
import PageTitle from '../components/PageTitle.jsx';
import CourseDetail, { CourseInfo } from '../components/CourseDetail.jsx';

function useLoad(load, dependencies) {
  const [state, set] = useState({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    set({});
    load().then(data => { if (active) set({ data }); })
      .catch(e => { if (active) set({ error: e.message }); });
    return () => { active = false; };
  }, [...dependencies, retry]);
  return { data: state.data, notice: state.error && <p role="alert">{state.error}
    <button className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button></p> };
}

const options = labels => Object.entries(labels).map(([id, name]) => <option key={id} value={id}>{name}</option>);

function Filters({ filters, change, tracks, compose }) {
  function select(key, label, children) {
    return <label className="field">{label}
      <select value={filters[key] || ''} onChange={e => change(changeFilter(filters, key, e.target.value))}>
        <option value="">전체</option>
        {children}
      </select>
    </label>;
  }
  return <div className="course-fields">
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
    {filters.category === 'LIBERAL_DISTRIBUTION' &&
      select('liberalArea', '영역', LIBERAL_AREAS.map(area => <option key={area}>{area}</option>))}
    {select('credits', '학점', options({ 1: '1학점', 2: '2학점', 3: '3학점' }))}
    {select('termCode', '개설 학기', <>
      {options({ 1: TERM_LABELS[1], 2: TERM_LABELS[2] })}
      <optgroup label="개설 자료 없음" disabled>
        {options({ SUMMER: TERM_LABELS.SUMMER, WINTER: TERM_LABELS.WINTER, SANGSANG: TERM_LABELS.SANGSANG })}
      </optgroup>
    </>)}
    <button className="button secondary" onClick={() => change({})}>초기화</button>
  </div>;
}

export default function Courses({ token, onUnauthenticated }) {
  const auth = useMemo(() => ({ token, onUnauthenticated }), [token, onUnauthenticated]);
  const [params] = useSearchParams();
  const [target, setTarget] = useState(params.get('roadmapId') || '');
  const [term, setTerm] = useState(params.get('termId') || '');
  const maps = useLoad(() => getMyRoadmaps(token, onUnauthenticated), [auth]);
  const tracks = useLoad(() => getTracks(token, onUnauthenticated), [auth]);
  const roadmapId = maps.data?.items.find(m => m.id === target)?.id || '';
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
  const trigger = useRef(null);

  function change(next) {
    choose(null);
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
          return { items: [...new Map(rows.map(c => [c.id, c])).values()], next: page.nextCursor };
        });
      } catch (e) {
        if (!signal.aborted) setResults(prev => ({ ...prev, loading: false, error: e.message }));
      }
    }, cursor ? 0 : 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [auth, composing, filters, cursor, retry]);

  return <>
    <PageTitle title="교과목 검색">
      {roadmapId && <Link className="button secondary" to={'/roadmaps/' + roadmapId + '/edit'}>로드맵 보기</Link>}
    </PageTitle>
    <fieldset className="panel" disabled={busy}>
      <legend>수강 계획</legend>
      <div className="course-fields">
        <label className="field">대상 로드맵<select value={roadmapId} onChange={e => {
          setTarget(e.target.value); setTerm('');
        }}>
          <option value="">로드맵 선택</option>
          {maps.data?.items.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
        </select></label>
        <label className="field">대상 학기<select value={termId || ''} disabled={!terms.length}
          onChange={e => setTerm(e.target.value)}>
          <option value="">학기 선택</option>
          {terms.map(t => <option key={t.id} value={t.id}>{t.planYear}학년 {TERM_LABELS[t.termCode]}</option>)}
        </select></label>
        {maps.data?.items.length === 0 && <Link to="/roadmaps">먼저 로드맵을 만들어 주세요.</Link>}
      </div>
      {maps.notice}{map.notice}{notice}
      <Filters {...{ filters, change, compose }} tracks={tracks.data?.items || []} />
      {tracks.notice}
      <p>개설 이력은 향후 개설을 보장하지 않습니다. 개설 자료가 없는 과목도 검색됩니다.</p>
    </fieldset>
    <div className={'course-grid catalog' + (course ? ' detail-open' : '')}>
      <div className="course-list">
        {results.items.map(item => <article key={item.id} className={'panel' + (course === item ? ' selected' : '')}>
          <div className="split">
            <h2>{item.name}</h2>
            <button className="button secondary" disabled={busy} aria-expanded={course === item}
              aria-label={item.name + ' 상세보기'} onClick={e => { trigger.current = e.currentTarget; choose(item); }}>상세보기</button>
          </div>
          <CourseInfo course={item} status={courseStatus(item, history, planned)} />
        </article>)}
        {results.loading ? <p role="status">검색 중…</p> : results.error ? <p role="alert">{results.error}
          <button className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button></p>
          : results.next ? <button className="button secondary" onClick={() => setCursor(results.next)}>더 보기</button>
          : !results.items.length && <p role="status">검색 결과가 없습니다.</p>}
      </div>
      {course && <CourseDetail key={course.id} status={courseStatus(course, history, planned)} loading={loading} {...{ course, auth, roadmapId, termId, busy, setBusy }}
        close={() => { choose(null); trigger.current?.focus(); }} />}
    </div>
  </>;
}
