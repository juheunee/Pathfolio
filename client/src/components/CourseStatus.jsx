import React, { useEffect, useState } from 'react';
import { apiRequest, getAcademicRecords } from '../api.js';
import { courseHistory } from '../courseStatus.js';
import './courseStatus.css';

export function useCourseHistory(token, onUnauthenticated, withOptions = false) {
  const [state, setState] = useState({});
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const { signal } = controller;
    setState({});
    Promise.all([
      getAcademicRecords(token, onUnauthenticated, signal),
      withOptions && apiRequest('/me/retake-options', { token, onUnauthenticated, signal }).catch(() => null),
    ]).then(([records, options]) => {
      if (!signal.aborted) setState({
        token, history: courseHistory(records, options), error: withOptions && !options,
      });
    }).catch(() => {
      if (!signal.aborted) setState({ token, error: true });
    });
    return () => controller.abort();
  }, [token, onUnauthenticated, withOptions, attempt]);
  if (!token || state.token !== token) return { loading: !!token };
  return {
    history: state.history,
    notice: state.error && <p role="alert">{state.history ? '재수강 대상 조회에 실패해 과목별 배치 검사로 확인합니다.' : '이수 상태를 불러오지 못했습니다.'}{' '}
      <button className="button secondary" onClick={() => retry(n => n + 1)}>다시 시도</button></p>,
  };
}

export default function CourseStatus({ status }) {
  const { label, locked, retake, term } = status;
  return <>
    {label && <span className="course-status" data-retake={retake}>
      {locked && <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="3" y="7" width="10" height="8" rx="2" /><path d="M5 7V4a3 3 0 0 1 6 0v3M8 10v2" />
      </svg>}{label}
    </span>}
    {/* 이미 들었거나 듣는 과목은 이수 상태만 표시 */}
    {term && !locked && <span className="course-status planned">{term} 계획</span>}
  </>;
}
