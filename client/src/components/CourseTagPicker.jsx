import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addCourseTag, createLatestSearch, MAX_COURSE_TAGS, removeCourseTag,
} from '../communityCourseTags.js';

export default function CourseTagPicker({ auth, value, onChange, disabled = false }) {
  const [query, setQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState({ status: 'idle', items: [], error: '' });
  const [notice, setNotice] = useState('');
  const runner = useRef(null);
  const credentials = useMemo(() => ({ token: auth.token, onUnauthenticated: auth.onUnauthenticated }),
    [auth.token, auth.onUnauthenticated]);

  useEffect(() => {
    runner.current = createLatestSearch();
    setQuery('');
    setSearch({ status: 'idle', items: [], error: '' });
    setNotice('');
    return () => runner.current?.cancel();
  }, [credentials.token]);

  useEffect(() => {
    if (composing) return;
    const trimmed = query.trim();
    if (!trimmed) {
      runner.current?.cancel();
      setSearch({ status: 'idle', items: [], error: '' });
      return;
    }
    setSearch(prev => ({ ...prev, status: 'loading', error: '' }));
    const timer = setTimeout(async () => {
      const result = await runner.current?.run(credentials, trimmed);
      if (!result || result.stale) return;
      if (result.error) {
        setSearch({ status: 'error', items: [], error: result.error.message || '교과목을 검색하지 못했습니다.' });
      } else {
        setSearch({ status: 'ready', items: result.items, error: '' });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      runner.current?.cancel();
    };
  }, [credentials, composing, query, retry]);

  const selectedIds = useMemo(() => new Set(value.map(item => item.id)), [value]);
  const full = value.length >= MAX_COURSE_TAGS;

  function select(course) {
    const result = addCourseTag(value, course);
    setNotice(result.error);
    if (!result.error) onChange(result.items);
  }

  function remove(courseId) {
    setNotice('');
    onChange(removeCourseTag(value, courseId));
  }

  function clearQuery() {
    setQuery('');
    setNotice('');
    runner.current?.cancel();
    setSearch({ status: 'idle', items: [], error: '' });
  }

  return <section className="cm-course-picker" aria-labelledby="cm-course-picker-label">
    <div className="split cm-course-picker-head">
      <label id="cm-course-picker-label" htmlFor="cm-course-search">관련 교과목 (선택)</label>
      <span className="cm-course-counter" aria-live="polite">{value.length} / {MAX_COURSE_TAGS}</span>
    </div>
    <p className="cm-course-hint">교양이나 다른 트랙 과목도 최대 {MAX_COURSE_TAGS}개까지 태그할 수 있어요. 이미 이수한 과목도 추천용으로 추가할 수 있습니다.</p>
    {value.length > 0 && <ul className="cm-selected-courses" aria-label="선택된 관련 교과목">
      {value.map(tag => <li key={tag.id} className="cm-selected-chip">
        <span className="cm-selected-chip-text">
          <strong>{tag.name}</strong>
          {tag.code && <small>{tag.code}</small>}
        </span>
        <button type="button" className="cm-chip-remove" disabled={disabled}
          aria-label={`${tag.name} 선택 해제`} onClick={() => remove(tag.id)}>×</button>
      </li>)}
    </ul>}
    <div className="cm-course-search-row">
      <input id="cm-course-search" type="search" maxLength={50} disabled={disabled}
        placeholder="과목명 또는 과목 코드 검색 (예: 컴퓨터, CTE0001)"
        value={query}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={e => {
          setComposing(false);
          setQuery(e.target.value);
        }}
        onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
        onChange={e => { setNotice(''); setQuery(e.target.value); }} />
      {query && <button type="button" className="cm-link" disabled={disabled} onClick={clearQuery}>초기화</button>}
    </div>
    {full && <p role="status" className="cm-course-limit">최대 {MAX_COURSE_TAGS}개까지 선택할 수 있어요. 다른 교과목을 추가하려면 기존 태그를 해제해 주세요.</p>}
    {notice && <p role="alert" className="form-error">{notice}</p>}
    {query.trim() && <div className="cm-course-results" aria-live="polite">
      {search.status === 'loading' && <p role="status" className="cm-course-status">교과목을 검색하는 중…</p>}
      {search.status === 'error' && <div role="alert" className="cm-course-status form-error">
        <span>{search.error}</span>
        <button type="button" className="button secondary" disabled={disabled}
          onClick={() => setRetry(n => n + 1)}>다시 시도</button>
      </div>}
      {search.status === 'ready' && search.items.length === 0 &&
        <p role="status" className="cm-course-status">일치하는 교과목이 없어요.</p>}
      {search.status === 'ready' && search.items.length > 0 && <ul aria-label="교과목 검색 결과">
        {search.items.map(course => {
          const picked = selectedIds.has(course.id);
          return <li key={course.id} className="cm-course-result-item">
            <div className="cm-course-result-info">
              <strong>{course.name}</strong>
              {course.meta && <small>{course.meta}</small>}
            </div>
            <button type="button" className={picked ? 'button secondary' : 'button secondary cm-course-add'}
              disabled={disabled || picked || full}
              aria-label={picked ? `${course.name} 선택됨` : `${course.name} 선택`}
              onClick={() => select(course)}>
              {picked ? '선택됨' : '선택'}
            </button>
          </li>;
        })}
      </ul>}
    </div>}
  </section>;
}
