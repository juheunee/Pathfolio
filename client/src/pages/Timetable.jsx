import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { friendError, listFriends, refreshOnFocus, sharingSummary } from '../friendsApi.js';
import { friendLabel } from '../friendRoadmaps.js';
import { loadTimetable } from '../timetableApi.js';
import { commonGaps, comparisonView, days, duration, overlayBlocks, range, sessions, sharedCourses, windowRule } from '../timetable.js';
import WeekGrid from '../components/WeekGrid.jsx';
import './friends.css';
import './timetable.css';

const home = '/community/friends';
const labels = { mine: '내 시간표', friend: '친구 시간표', side: '나란히 비교', overlay: '겹쳐 보기' };
const missing = {
  PARTIAL: '일부 수업 정보가 누락되어 확인 가능한 시간만 표시합니다.',
  UNKNOWN: '이번 학기 시간표 정보가 제공되지 않았어요.',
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
          {item.user.label}{status && ' · ' + (status.canCompare ? '비교 가능' : status.canView ? '조회 가능' : '미공유')}
        </option>;
      })}
    </select>
    {page.nextCursor && <button type="button" className="cm-link" disabled={cursor === page.nextCursor}
      onClick={() => setCursor(page.nextCursor)}>친구 더보기</button>}
    {error && <small role="alert">{error}</small>}
    {!id && page.nextCursor === null && !page.items.some(item => item.timetableSharing.canCompare) &&
      <small>서로 공유한 친구가 없어요. <Link to={home}>친구 관리</Link>에서 공유를 켜 보세요.</small>}
  </div>;
}

function GapBanner({ result, courses, selected, choose, onJump, peerLabel }) {
  const best = result?.longest;
  const sameSectionCount = courses.filter(c => c.sameSection).length;
  return <section className="tt-gap-strip" aria-label="공통 공강 요약">
    <div className="tt-gap-main">
      <span className="tt-gap-kicker">{peerLabel && peerLabel + '님과의 '}가장 긴 공통 공강</span>
      {result ? (best ? <div className="tt-gap-best-row">
        <button type="button" className={'tt-gap-best-btn' + (selected === best ? ' is-selected' : '')}
          onClick={() => choose(best)}>
          <strong>{days[best.day - 1]}요일 {range(best)}</strong>
          <span className="tt-gap-duration">{duration(best.length)}</span>
        </button>
        <span className="tt-gap-meta">총 {result.gaps.length}개 구간 · 수업이 없는 시간 기준</span>
      </div> : <p className="tt-gap-empty">월–금 {range(windowRule)}에 30분 이상 공통 공강이 없어요.</p>)
        : <p className="tt-gap-empty">두 시간표의 수업 정보가 모두 확인되어야 공통 공강을 계산할 수 있어요.</p>}
    </div>
    <div className="tt-gap-side">
      <span className="tt-stat-pill">같은 과목 <b>{courses.length}</b>개{sameSectionCount > 0 && ` (같은 분반 ${sameSectionCount}개)`}</span>
      {result && <button type="button" className="tt-jump" onClick={onJump}>요일별 공강 ↓</button>}
    </div>
  </section>;
}

function Summary({ result, courses, selected, choose }) {
  return <aside className="tt-summary" aria-label="공통 공강과 수강 과목">
    <section className="tt-gaps-panel">
      <div className="tt-panel-head">
        <h2>요일별 공통 공강</h2>
        {result && <span className="tt-panel-count">{result.gaps.length}개</span>}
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
      </div> : <p className="tt-empty-note">선택한 범위에서 30분 이상 함께 수업이 없는 시간이 없어요.</p>)
        : <p className="tt-empty-note">두 사람의 수업 정보가 모두 확인되어야 공통 공강을 계산할 수 있어요.</p>}
      <p className="tt-basis">월–금 {range(windowRule)} · {windowRule.minimum}분 이상 · 수업이 없는 시간 기준이며 개인 일정은 포함되지 않아요.</p>
    </section>
    <section className="tt-shared">
      <div className="tt-panel-head">
        <h2>확인된 같은 과목</h2>
        <span className="tt-panel-count">{courses.length}개</span>
      </div>
      {courses.length > 0 ? <ul className="tt-shared-list">
        {courses.map(({ item, other, sameSection }) => <li key={item.courseId}>
          <div className="tt-shared-title">
            <strong>{item.courseName}</strong>
            <span className={'tt-course-badge' + (sameSection ? ' together' : ' diff')}>
              {sameSection ? '함께 듣는 수업' : '다른 분반'}
            </span>
          </div>
          <p>{sameSection ? `${item.courseCode} · ${item.sectionNo}분반`
            : `${item.courseCode} · 나 ${item.sectionNo}분반 / 친구 ${other.sectionNo}분반`}</p>
        </li>)}
      </ul> : <p className="tt-empty-note">함께 수강 중인 같은 과목이 없어요.</p>}
    </section>
  </aside>;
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

  function choose(slot) {
    setView({ ...view, chosen: slot });
    const cell = wrap.current?.querySelector('[data-day="' + slot.day + '"]');
    const mark = cell && [...cell.querySelectorAll('.tt-gap')].find(el => el.dataset.start === String(slot.start));
    mark?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  }

  return <div className="tt-board" ref={wrap}>
    <div className="tt-tools">
      {paired ? <div className="tt-modes" role="group" aria-label="표시 방식">
        {modes.map(name => <button key={name} type="button" aria-pressed={name === mode}
          onClick={() => setView({ ...view, mode: name })}>{labels[name]}</button>)}
      </div> : <h2 className="tt-single-heading">{mode === 'friend' ? friendTitle : labels[mode]}</h2>}
      <div className="tt-key" aria-label="시간표 범례">
        {mode !== 'friend' && <span className="mine">내 수업</span>}
        {mode !== 'mine' && <span className="peer">{peerLabel ? peerLabel + '님의 수업' : '친구 수업'}</span>}
        {hasTogether && <span className="together">함께 듣는 수업 (같은 분반)</span>}
        {comparing && result && <span className="free">공통 공강</span>}
      </div>
    </div>
    {paired && !sameTerm && <p className="tt-note">학기가 달라 두 시간표를 비교할 수 없어요.</p>}
    {visible.map(g => {
      const reason = missing[g.table.coverage] ?? (!g.valid ? missing.PARTIAL : null);
      return reason && <p className="tt-note" key={g.key}>{g.title} · {reason}</p>;
    })}
    {comparing && <GapBanner peerLabel={peerLabel} result={result} courses={courses} selected={selected} choose={choose}
      onJump={() => wrap.current?.querySelector('.tt-summary')?.scrollIntoView({ behavior: 'smooth' })} />}
    <div className={'tt-content' + (comparing ? ' compare' : '') + (mode === 'side' ? ' is-side' : '')}>
      {visible.some(g => g.blocks.length) ? <WeekGrid key={mode} groups={groups} gaps={comparing ? result?.gaps ?? [] : []}
        selected={selected} /> : <div className="panel tt-empty-board"><p>표시할 수업이 없어요.</p></div>}
      {comparing && <Summary result={result} courses={courses}
        selected={selected} choose={choose} />}
    </div>
    {visible.some(g => g.table.isSample) && <p className="tt-hint">시연용으로 구성된 2026학년도 2학기 시간표이며 실제 수강신청 내역과 다를 수 있습니다.</p>}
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
  return <div className="tt-page">
    <header className="tt-header">
      <div className="tt-heading">
        <Link className="cm-back" to={home}>← 친구 관리</Link>
        <div className="tt-title-row">
          <h1 tabIndex={-1}>주간 시간표</h1>
          <span className="tt-term-pill">2026학년도 2학기</span>
        </div>
      </div>
      {data && !data.unavailable && !data.error &&
        <FriendPicker auth={auth} id={id} access={access} onPeerLabel={setPeerLabel}
          selectedLabel={friendLabel(selection, viewerId, id)} />}
    </header>
    {access && summary && <div className="tt-status">
      <div className="tt-status-main">
        {peerLabel && <strong className="tt-peer-name">{peerLabel}</strong>}
        <span className={'friend-state ' + summary.key}>{summary.badge}</span>
        <span className="tt-status-detail">{summary.mineLabel} · {summary.peerLabel}</span>
      </div>
      <Link className="cm-link tt-status-link" to={home}>공유 설정</Link>
    </div>}
    {!data ? <p role="status">시간표를 확인하고 있어요…</p>
      : data.error || data.unavailable ? <div role="alert" className="panel tt-blocked">
        <strong>{data.error ? '시간표를 불러오지 못했어요.' : '시간표에 접근할 수 없어요.'}</strong>
        <p>{data.error ?? '친구 관계가 해제되었거나 상대방이 시간표 공유를 중지했어요.'}</p>
        <div className="friend-actions">
          <button type="button" className="button secondary" onClick={() => setAttempt(n => n + 1)}>다시 확인</button>
          <Link className="button" to={home}>친구 관리로 돌아가기</Link>
        </div>
      </div>
      : access && !access.canView ? <div className="panel tt-blocked">
        <strong>친구의 시간표 공유가 필요해요.</strong>
        {!access.sharingWithFriend && <p>{summary.hint}</p>}
        <div className="friend-actions">
          <Link className="button secondary" to={home}>친구 관리에서 공유 확인</Link>
        </div>
      </div>
      : <>
        {access && !access.canCompare && <p className="callout tt-oneway">
          내 시간표도 이 친구에게 공유하면 겹쳐 보기와 공통 공강 계산을 이용할 수 있어요.{' '}
          <Link to={home}>친구 관리에서 공유 켜기</Link>
        </p>}
        <Board {...data} view={view} setView={setView} peerLabel={peerLabel} />
      </>}
  </div>;
}
