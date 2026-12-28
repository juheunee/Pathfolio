import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { friendError, listFriends } from '../friendsApi.js';
import { loadTimetable } from '../timetableApi.js';
import { commonGaps, comparisonView, days, duration, overlayBlocks, range, sessions, sharedCourses, windowRule } from '../timetable.js';
import WeekGrid from '../components/WeekGrid.jsx';
import './timetable.css';

const home = '/community/friends';
const labels = { mine: '내 시간표', friend: '친구 시간표', side: '나란히 비교', overlay: '겹쳐 보기' };
const missing = {
  PARTIAL: '일부 수업 정보가 누락되어 확인 가능한 시간만 표시합니다.',
  UNKNOWN: '이번 학기 시간표 정보가 제공되지 않았어요.',
  EMPTY: '등록된 수업이 없어요.',
};

function FriendPicker({ auth, id, access }) {
  const navigate = useNavigate();
  const [page, setPage] = useState({ items: [] });
  const [cursor, setCursor] = useState(null);
  const [error, setError] = useState('');
  const { token, onUnauthenticated } = auth;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    listFriends({ token, onUnauthenticated, signal }, 'friends', cursor).then(data => {
      if (!signal.aborted) setPage(old => ({ ...data, items: [...old.items, ...data.items] }));
    }).catch(e => { if (!signal.aborted) setError(friendError(e)); });
    return () => controller.abort();
  }, [token, onUnauthenticated, cursor]);
  return <div className="tt-picker">
    <select aria-label="시간표 선택" value={id ?? ''} onChange={e => {
      const next = e.target.value;
      navigate(home + (next ? '/' + next : '') + '/timetable');
    }}>
      <option value="">내 시간표</option>
      {id && !page.items.some(item => item.id === id) && <option value={id}>선택한 친구</option>}
      {page.items.map(item => {
        const status = item.id === id ? access : item.timetableSharing;
        return <option key={item.id} value={item.id}>
          {item.user.label}{status && ' · ' + (status.canCompare ? '비교 가능' : status.canView ? '조회 가능' : '미공유')}
        </option>;
      })}
    </select>
    {page.nextCursor && <button className="cm-link" disabled={cursor === page.nextCursor}
      onClick={() => setCursor(page.nextCursor)}>친구 더보기</button>}
    {error && <small role="alert">{error}</small>}
    {!id && page.nextCursor === null && !page.items.some(item => item.timetableSharing.canCompare) &&
      <small>서로 공유한 친구가 없어요.</small>}
  </div>;
}

function Summary({ result, courses, selected, choose }) {
  const best = result?.longest;
  return <aside className="tt-summary" aria-label="공통 공강과 수강 과목">
    {result ? <>
      <section className="tt-best">
        <h2>가장 긴 공통 공강</h2>
        {best ? <>
          <strong>{days[best.day - 1]}요일 {range(best)}</strong>
          <span>{duration(best.length)}</span>
        </> : <p>선택한 범위에서 30분 이상 함께 수업이 없는 시간이 없어요.</p>}
      </section>
      {best && <section>
        <h2>요일별 공통 공강</h2>
        {windowRule.weekdays.map(day => {
          const slots = result.gaps.filter(g => g.day === day);
          return <div className="tt-day-list" key={day}>
            <strong>{days[day - 1]}</strong>
            <div>{slots.length ? slots.map(slot =>
              <button key={slot.start} aria-pressed={selected === slot} onClick={() => choose(slot)}>
                {range(slot)} <span>{duration(slot.length)}</span>
              </button>) : '없음'}</div>
          </div>;
        })}
      </section>}
    </> : <p>두 사람의 수업 정보가 모두 확인되어야 공통 공강을 계산할 수 있어요.</p>}
    <section className="tt-shared">
      <h2>확인된 같은 과목 {courses.length}개</h2>
      {courses.map(({ item, other, sameSection }) => <div key={item.courseId}>
        <strong>{item.courseName}</strong>
        <p>{sameSection ? '함께 듣는 수업 · ' + item.sectionNo + '분반'
          : '다른 분반 · 나 ' + item.sectionNo + ' / 친구 ' + other.sectionNo}</p>
      </div>)}
    </section>
  </aside>;
}

function Board({ mine, friend, access, result, view, setView }) {
  const paired = Boolean(mine && friend && access?.canCompare === true);
  const sameTerm = paired && mine.academicYear === friend.academicYear && mine.termCode === friend.termCode;
  const { mode, chosen } = view;
  const wrap = useRef(null);
  const comparing = mode === 'overlay' || mode === 'side';
  const courses = comparing ? sharedCourses(mine.items, friend.items) : [];
  const visible = [
    { title: labels.mine, table: mine, ...sessions(mine, '나') },
    { title: labels.friend, table: friend, ...sessions(friend, '친구') },
  ].filter(g => g.table && (comparing || g.title === labels[mode]));
  const groups = mode === 'overlay'
    ? [{ title: '겹쳐 보기', blocks: overlayBlocks(visible[0].blocks, visible[1].blocks) }] : visible;
  const modes = sameTerm ? Object.keys(labels) : paired ? ['mine', 'friend'] : [mode];
  const selected = chosen ?? result?.longest;

  function choose(slot) {
    setView({ ...view, chosen: slot });
    const cell = wrap.current.querySelector('[data-day="' + slot.day + '"]');
    const mark = [...cell.querySelectorAll('.tt-gap')].find(el => el.dataset.start === String(slot.start));
    mark?.scrollIntoView({ block: 'center', inline: 'center' });
  }

  return <div className="tt-board" ref={wrap}>
    <div className="tt-tools">
      {paired ? <div className="tt-modes" role="group" aria-label="표시 방식">
        {modes.map(name => <button key={name} aria-pressed={name === mode} onClick={() => setView({ ...view, mode: name })}>{labels[name]}</button>)}
      </div> : <h2>{labels[mode]}</h2>}
      <div className="tt-key">
        {mode !== 'friend' && <span>내 수업</span>}
        {mode !== 'mine' && <span className="peer">친구 수업</span>}
        {comparing && result && <span className="free">공통 공강</span>}
      </div>
    </div>
    {paired && !sameTerm && <p>학기가 달라 두 시간표를 비교할 수 없어요.</p>}
    {visible.map(g => {
      const reason = missing[g.table.coverage] ?? (!g.valid ? missing.PARTIAL : null);
      return reason && <p className="tt-note" key={g.title}>{g.title} · {reason}</p>;
    })}
    {comparing && <div className="tt-caption">
      <p className="tt-hint">시연 기준 · 월–금 {range(windowRule)} · {windowRule.minimum}분 이상 · 개인 일정은 포함되지 않습니다.</p>
      <strong>같은 과목 {courses.length}개 · 같은 분반 {courses.filter(c => c.sameSection).length}개</strong>
    </div>}
    {comparing && result && <button className="tt-jump" onClick={() => wrap.current.querySelector('.tt-summary').scrollIntoView()}>
      {result.longest && '최장 ' + days[result.longest.day - 1] + ' ' + range(result.longest) + ' · '}공강 목록 ↓
    </button>}
    <div className={'tt-content' + (comparing ? ' compare' : '')}>
      {visible.some(g => g.blocks.length) ? <WeekGrid key={mode} groups={groups} gaps={comparing ? result?.gaps ?? [] : []}
        selected={selected} /> : <div />}
      {comparing && <Summary result={result} courses={courses}
        selected={selected} choose={choose} />}
    </div>
    {visible.some(g => g.table.isSample) && <p className="tt-hint">시연용으로 구성된 시간표이며 실제 수강신청 내역과 다를 수 있습니다.</p>}
  </div>;
}

export default function Timetable({ auth }) {
  const { friendshipId: id } = useParams();
  const { token, onUnauthenticated } = auth;
  const [view, setView] = useState(null);
  const [data, setData] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let controller;
    async function read() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      setData(null);
      try {
        const next = await loadTimetable({ token, onUnauthenticated, signal }, id);
        if (!signal.aborted) {
          const result = commonGaps(next.mine, next.friend, next.access);
          setView(previous => comparisonView(previous, next, result));
          setData({ ...next, result });
        }
      } catch (e) {
        if (signal.aborted) return;
        setView(null);
        setData(e.status === 404 || e.status === 403 ? { unavailable: true } : { error: friendError(e) });
      }
    }
    let timer;
    function recheck() {
      clearTimeout(timer);
      controller?.abort();
      setData(null);
      if (!document.hidden) timer = setTimeout(read, 60);
    }
    read();
    if (id) {
      window.addEventListener('focus', recheck);
      document.addEventListener('visibilitychange', recheck);
    }
    return () => {
      clearTimeout(timer);
      controller.abort();
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [token, onUnauthenticated, id, attempt]);
  const access = data?.access;
  return <div className="tt-page">
    <header>
      <div><Link className="cm-back" to={home}>← 친구 관리</Link>
        <h1 tabIndex={-1}>주간 시간표 <small>2026학년도 2학기</small></h1></div>
      <FriendPicker auth={auth} id={id} access={access} />
    </header>
    {access && <div className="tt-status">
      <span>나 {access.sharingWithFriend ? '공유 중' : '미공유'} · 친구 {access.sharedByFriend ? '공유 중' : '미공유'}</span>
      <span>{access.canCompare ? '비교 가능' : access.canView ? '친구 시간표만 조회 가능' : '조회 불가'}</span>
      <Link to={home}>공유 설정</Link>
    </div>}
    {!data ? <p role="status">시간표를 확인하고 있어요…</p>
      : data.error || data.unavailable ? <div role="alert" className="panel">
        <p>{data.error ?? '친구 관계가 없거나 시간표 공유가 해제됐어요.'}</p>
        <button className="button secondary" onClick={() => setAttempt(n => n + 1)}>다시 확인</button>
      </div>
      : access && !access.canView ? <p className="panel">친구가 시간표를 공유해야 볼 수 있어요. 서로 공유하면 비교할 수 있어요.</p>
      : <>
        {access && !access.canCompare && <p>내 시간표도 이 친구에게 공유하면 비교할 수 있어요.</p>}
        <Board {...data} view={view} setView={setView} />
      </>}
  </div>;
}
