import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMe } from '../api.js';
import { listEvents } from '../adminSchedule.js';
import { foldTermEvents, periodText, registrationPlan, targetNotice, todayText, upcomingEvents } from '../academicEvents.js';
import Tip from './Tip.jsx';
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

// 제목 옆 표시: 오늘 진행 중인 일정, 끝난 일정, 예시 일정
const EventBadges = ({ event, today }) => <>
  {event.startDate <= today && event.endDate >= today && <> <span className="badge">진행 중</span></>}
  {event.endDate < today && <> <span className="badge ended">종료</span></>}
  {event.isSample && <> <span className="badge amber">예시</span></>}
</>;

// 홈: 다가오는 일정 3개. 수강신청 일정에는 대표 로드맵의 해당 학기로 가는 버튼 표시
export function UpcomingEvents({ grade, roadmapId, token, onUnauthenticated }) {
  const { items, currentTermCode, error, reload } = useAcademicEvents(token, onUnauthenticated);
  const today = todayText();
  const upcoming = items && upcomingEvents(items, today, grade)
    .map(event => ({ ...event, notice: targetNotice(event, grade, currentTermCode) }));
  const plan = roadmapId && upcoming && registrationPlan(upcoming, grade, currentTermCode);
  return <section className="panel" aria-labelledby="upcoming-title">
    <h2 id="upcoming-title"><Tip text="일정은 바뀔 수 있어요. 신청 전에 학사공지를 확인해 주세요.">다가오는 학사일정</Tip></h2>
    {error ? <p role="alert">{error.message}<br />
      <button type="button" className="button secondary" onClick={reload}>다시 시도</button></p>
      : !upcoming ? <p role="status">학사일정을 불러오는 중이에요.</p>
      : upcoming.length === 0 ? <p className="empty">다가오는 학사일정이 없어요.</p>
      : <ul className="upcoming-events">{upcoming.map(event => <li key={event.id}>
          <span className="event-period">{periodText(event)}</span>
          <div className="event-body">
            <div>
              <strong>{event.title}</strong><EventBadges event={event} today={today} />
              {event.notice && <p>{event.notice}</p>}
              {event.description && <p className="muted">{event.description}</p>}
            </div>
            {plan?.eventId === event.id && <Link className="button secondary" to={'/roadmaps/' + roadmapId + '/edit'}
              state={{ focusSlot: plan }}>계획 보기</Link>}
          </div>
        </li>)}</ul>}
  </section>;
}

const TermEventList = ({ items, today }) => <ul>{items.map(event => <li key={event.id} className={event.endDate < today ? 'ended' : undefined}>
  <span className="event-period">{periodText(event)}</span>
  <span>{event.title}<EventBadges event={event} today={today} /></span>
</li>)}</ul>;

// 로드맵 학기 칸: 해당 학기 일정. 끝난 일정은 흐리게 표시하고, 모두 끝난 학기는 접힌 한 줄만 표시
export function TermEvents({ items }) {
  if (!items.length) return null;
  const today = todayText();
  const { shown, rest } = foldTermEvents(items, today);
  return <div className="term-events" role="group" aria-label="학사일정">
    {shown.length > 0 && <TermEventList items={shown} today={today} />}
    {rest.length > 0 && <details>
      <summary>{shown.length ? '나머지' : '지난'} 일정 {rest.length}개</summary>
      <TermEventList items={rest} today={today} />
    </details>}
  </div>;
}
