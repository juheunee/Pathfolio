import React, { useEffect, useState } from 'react';
import { getMe } from '../api.js';
import { eventCategories, listEvents } from '../adminSchedule.js';
import { foldTermEvents, periodText, targetNotice, todayText, upcomingEvents } from '../academicEvents.js';
import './academicEvents.css';

// 학사일정과 대상 확인에 쓰는 입학년도, 현재 학기 조회. token 이 없으면 조회하지 않음
export function useAcademicEvents(token, onUnauthenticated) {
  const [state, setState] = useState({});
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!token) return;
    let active = true;
    setState({});
    Promise.all([
      listEvents({ token, onUnauthenticated }),
      getMe(token, onUnauthenticated),
    ]).then(([body, me]) => {
      if (!Array.isArray(body?.items)) throw new Error('학사일정 응답 형식을 확인해야 합니다.');
      if (active) setState({ items: body.items, admissionYear: me?.admissionYear, currentTermCode: me?.currentTermCode });
    }).catch(error => {
      if (active && error.status !== 401) setState({ error });
    });
    return () => { active = false; };
  }, [token, onUnauthenticated, attempt]);
  return { ...state, reload: () => retry(n => n + 1) };
}

const SampleBadge = ({ event }) => event.isSample && <span className="badge amber">예시</span>;

// 홈: 다가오는 일정 3개
export function UpcomingEvents({ grade, token, onUnauthenticated }) {
  const { items, currentTermCode, error, reload } = useAcademicEvents(token, onUnauthenticated);
  const today = todayText();
  const upcoming = items && upcomingEvents(items, today, grade)
    .map(event => ({ ...event, notice: targetNotice(event, grade, currentTermCode) }));
  return <section className="panel" aria-labelledby="upcoming-title">
    <h2 id="upcoming-title">다가오는 학사일정</h2>
    {error ? <p role="alert">학사일정을 불러오지 못했습니다. {error.message}{' '}
      <button type="button" className="button secondary" onClick={reload}>다시 시도</button></p>
      : !upcoming ? <p role="status">학사일정을 불러오는 중입니다.</p>
      : upcoming.length === 0 ? <p className="empty">다가오는 학사일정이 없습니다.</p>
      : <>
        <ul className="upcoming-events">{upcoming.map(event => <li key={event.id}>
          <span className="event-period">{periodText(event)}</span>
          <div>
            <strong>{event.title}</strong> <span className="badge">{eventCategories[event.category]}</span>{' '}
            {event.startDate <= today && <span className="badge">진행 중</span>} <SampleBadge event={event} />
            {event.notice && <p>{event.notice}</p>}
            {event.description && <p className="muted">{event.description}</p>}
          </div>
        </li>)}</ul>
        <p className="muted">일정은 학교 사정에 따라 바뀔 수 있습니다. 신청 전에 학교 학사공지를 확인하세요.</p>
      </>}
  </section>;
}

const TermEventList = ({ items }) => <ul>{items.map(event => <li key={event.id}>
  <span className="event-period">{periodText(event)}</span>
  <span>{event.title} <SampleBadge event={event} /></span>
</li>)}</ul>;

// 로드맵 학기 칸: 해당 학기 일정. 모두 끝난 학기는 접힌 한 줄만 표시
export function TermEvents({ items }) {
  if (!items.length) return null;
  const { shown, rest } = foldTermEvents(items, todayText());
  return <div className="term-events" role="group" aria-label="학사일정">
    {shown.length > 0 && <TermEventList items={shown} />}
    {rest.length > 0 && <details>
      <summary>{shown.length ? '나머지' : '지난'} 일정 {rest.length}개</summary>
      <TermEventList items={rest} />
    </details>}
  </div>;
}
