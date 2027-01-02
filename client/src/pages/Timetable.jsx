import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { friendError, listFriends, refreshOnFocus, sharingSummary } from '../friendsApi.js';
import { friendLabel } from '../friendRoadmaps.js';
import { loadTimetable } from '../timetableApi.js';
import { commonGaps, comparisonView, days, duration, lessonInfo, overlayBlocks, range, sessions, sharedCourses, windowRule } from '../timetable.js';
import PageTitle from '../components/PageTitle.jsx';
import Tip from '../components/Tip.jsx';
import WeekGrid from '../components/WeekGrid.jsx';
import './friends.css';
import './timetable.css';

const home = '/community/friends';
const labels = { overlay: '겹쳐 보기', side: '나란히 비교', mine: '내 시간표', friend: '친구 시간표' };
const missing = {
  PARTIAL: '시간이 정해지지 않은 수업은 빠져 있어요.',
  UNKNOWN: '이번 학기 시간표가 아직 없어요.',
  EMPTY: '등록된 수업이 없어요.',
};

function FriendPicker({ auth, id, access, onPeerLabel, selectedLabel }) {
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
    }).catch(e => {
      if (signal.aborted) return;
      setPage({ items: [] });
      setError(friendError(e));
    });
    return () => controller.abort();
  }, [token, onUnauthenticated, cursor]);

  const currentPeer = id ? page.items.find(item => item.id === id) : null;
  // 두 번째 페이지 이후에서 선택한 친구도 관계 확인이 끝난 경우에만 표시한다.
  const label = currentPeer?.user.label ?? (access && page.nextCursor ? selectedLabel : null);
  useEffect(() => {
    onPeerLabel(label ?? '');
  }, [label, onPeerLabel]);

  return <div className="tt-picker">
    <select aria-label="시간표 선택" value={id ?? ''} onChange={e => {
      const next = e.target.value;
      navigate(home + (next ? '/' + next : '') + '/timetable');
    }}>
      <option value="">내 시간표</option>
      {id && !currentPeer && <option value={id}>{label || '선택한 친구'}</option>}
      {page.items.map(item => {
        const status = item.id === id ? access : item.timetableSharing;
        return <option key={item.id} value={item.id}>
          {item.user.label}{status && !status.canCompare && (status.canView ? ' (보기만 가능)' : ' (공유 안 함)')}
        </option>;
      })}
    </select>
    {page.nextCursor && <button type="button" className="cm-link" disabled={cursor === page.nextCursor}
      onClick={() => setCursor(page.nextCursor)}>친구 더보기</button>}
    {error && <small role="alert">{error}</small>}
    {!id && page.nextCursor === null && !page.items.some(item => item.timetableSharing.canCompare) &&
      <small><Link to={home}>친구</Link>와 시간표를 공유하면 비교할 수 있어요.</small>}
  </div>;
}


function Summary({ result, courses, selected, choose }) {
  return <aside className="tt-summary" aria-label="공통 공강과 수강 과목">
    <section className="tt-gaps-panel">
      <div className="tt-panel-head">
        <h2><Tip text={`월~금 ${range(windowRule)}에 두 사람 모두 수업이 없는 ${windowRule.minimum}분 이상의 시간이에요. 수업이 아닌 일정은 들어 있지 않아요.`}>공통 공강</Tip></h2>
      </div>
      {result ? (result.gaps.length > 0 ? <div className="tt-day-groups">
        {windowRule.weekdays.map(day => {
          const slots = result.gaps.filter(g => g.day === day);
          return <div className="tt-day-list" key={day}>
            <strong>{days[day - 1]}</strong>
            <div className="tt-slot-chips">{slots.length ? slots.map(slot => {
              const isBest = result.longest === slot;
              return <button key={slot.start} type="button" aria-pressed={selected === slot}
                className={isBest ? 'is-best' : ''} onClick={() => choose(slot)}>
                <span>{range(slot)}</span>
                <small>{duration(slot.length)}</small>
              </button>;
            }) : <span className="tt-day-none">없음</span>}</div>
          </div>;
        })}
      </div> : <p className="tt-empty-note">겹치는 공강이 없어요.</p>)
        : <p className="tt-empty-note">빠진 수업 시간이 있어 계산하지 못했어요.</p>}
    </section>
    <section className="tt-shared">
      <div className="tt-panel-head">
        <h2>같은 과목</h2>
      </div>
      {courses.length > 0 ? <ul className="tt-shared-list">
        {courses.map(({ item, other, sameSection }) => <li key={item.courseId}>
          <div className="tt-shared-title">
            <strong>{item.courseName}</strong>
            <span className={'tt-course-badge' + (sameSection ? ' together' : ' diff')}>
              {sameSection ? '같은 분반' : '다른 분반'}
            </span>
          </div>
          <CourseInfo item={item} other={sameSection ? null : other} />
        </li>)}
      </ul> : <p className="tt-empty-note">같이 듣는 과목이 없어요.</p>}
    </section>
  </aside>;
}

function CourseInfo({ item, other }) {
  const { text } = lessonInfo(item, other);
  return text && <p>{text}</p>;
}

export function Board({ mine, friend, access, result, view, setView, peerLabel }) {
  const paired = Boolean(mine && friend && access?.canCompare === true);
  const sameTerm = paired && mine.academicYear === friend.academicYear && mine.termCode === friend.termCode;
  const { mode, chosen } = view;
  const wrap = useRef(null);
  const comparing = mode === 'overlay' || mode === 'side';
  const courses = comparing ? sharedCourses(mine.items, friend.items) : [];
  const friendTitle = peerLabel ? `${peerLabel}님의 시간표` : labels.friend;
  const visible = [
    { key: 'mine', title: labels.mine, count: mine?.items?.length ?? 0, table: mine, ...sessions(mine, '나') },
    { key: 'friend', title: friendTitle, count: friend?.items?.length ?? 0, table: friend, ...sessions(friend, '친구') },
  ].filter(g => g.table && (comparing || g.key === mode));
  const groups = mode === 'overlay'
    ? [{ key: 'overlay', title: '겹쳐 보기', blocks: overlayBlocks(visible[0].blocks, visible[1].blocks) }] : visible;
  const hasTogether = mode === 'overlay' && groups[0].blocks.some(b => b.owner === '함께');
  const modes = sameTerm ? Object.keys(labels) : paired ? ['mine', 'friend'] : [mode];
  const selected = chosen ?? result?.longest;
  const notes = visible.map(g => [g, missing[g.table.coverage] ?? (!g.valid && missing.PARTIAL)]).filter(([, reason]) => reason);
  const filled = visible.some(g => g.blocks.length);

  function choose(slot) {
    setView({ ...view, chosen: slot });
    const cell = wrap.current?.querySelector('[data-day="' + slot.day + '"]');
    const mark = cell && [...cell.querySelectorAll('.tt-gap')].find(el => el.dataset.start === String(slot.start));
    mark?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  }

  return <div className="tt-board" ref={wrap}>
    {paired && <div className="view-controls tt-tools" role="group" aria-label="표시 방식">
      {modes.map(name => <button key={name} type="button" aria-pressed={name === mode}
        onClick={() => setView({ ...view, mode: name })}>{labels[name]}</button>)}
      {comparing && <div className="tt-key" aria-label="시간표 범례">
        <span className="mine">내 수업</span>
        <span className="peer">{peerLabel ? peerLabel + '님의 수업' : '친구 수업'}</span>
        {hasTogether && <span className="together">함께 듣는 수업</span>}
        {result && <span className="free">공통 공강</span>}
      </div>}
    </div>}
    {paired && !sameTerm && <p className="tt-note">학기가 달라 두 시간표를 비교할 수 없어요.</p>}
    {filled && notes.map(([g, reason]) => <p className="tt-note" key={g.key}>{comparing && g.title + ': '}{reason}</p>)}
    <div className={'tt-content' + (comparing ? ' compare' : '') + (mode === 'side' ? ' is-side' : '')}>
      {filled ? <WeekGrid key={mode} groups={groups} gaps={comparing ? result?.gaps ?? [] : []}
        selected={selected} /> : <div className="panel tt-empty-board"><p>{notes[0]?.[1] ?? missing.EMPTY}</p></div>}
      {comparing && <Summary result={result} courses={courses}
        selected={selected} choose={choose} />}
    </div>
  </div>;
}

export default function Timetable({ auth, viewerId, selection, onSelect }) {
  const { friendshipId: id } = useParams();
  const { token, onUnauthenticated } = auth;
  const [view, setView] = useState(null);
  const [data, setData] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [peerLabel, setPeerLabel] = useState('');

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
        onSelect?.(null);
        setView(null);
        setData(e.status === 404 || e.status === 403 ? { unavailable: true } : { error: friendError(e) });
      }
    }
    // 내 시간표의 선택 목록에도 친구 이름이 있으므로 모든 화면에서 함께 폐기한다.
    const unsubscribe = refreshOnFocus(window, read, () => {
      controller?.abort();
      setPeerLabel('');
      setData(null);
    });
    if (!document.hidden) read();
    return () => {
      unsubscribe();
      controller?.abort();
    };
  }, [token, onUnauthenticated, id, attempt, onSelect]);

  const access = data?.access;
  const summary = access ? sharingSummary(access) : null;
  const term = '2026학년도 2학기';
  return <div className="tt-page">
    {id && <Link className="cm-back" to={home}>← 친구</Link>}
    <PageTitle title="시간표">
      <span className="badge">{data?.mine?.isSample || data?.friend?.isSample
        ? <Tip text="시연용으로 만든 시간표예요. 실제 수강신청과 다를 수 있어요.">{term}</Tip> : term}</span>
      {data && !data.unavailable && !data.error &&
        <FriendPicker auth={auth} id={id} access={access} onPeerLabel={setPeerLabel}
          selectedLabel={friendLabel(selection, viewerId, id)} />}
    </PageTitle>
    {!data ? <p role="status">불러오는 중…</p>
      : data.error || data.unavailable ? <div role="alert" className="panel tt-blocked">
        <strong>{data.error ?? '친구가 시간표를 공유하지 않아 볼 수 없어요.'}</strong>
        {data.error && <button type="button" className="button secondary" onClick={() => setAttempt(n => n + 1)}>다시 시도</button>}
      </div>
      : access && !access.canView ? <div className="panel tt-blocked">
        <strong>{summary.hint}</strong>
      </div>
      : <>
        {access && !access.canCompare && <p className="callout tt-oneway">
          {summary.hint} <Link to={home}>공유하기</Link>
        </p>}
        <Board {...data} view={view} setView={setView} peerLabel={peerLabel} />
      </>}
  </div>;
}
