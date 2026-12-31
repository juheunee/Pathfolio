import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import FriendInvite from '../components/FriendInvite.jsx';
import { changeRelation, countLabel, friendError, friendGone, listFriends, refreshOnFocus, sharing, sharingSummary } from '../friendsApi.js';
import { friendMapsPath } from '../friendRoadmaps.js';
import './friends.css';

const views = { friends: '내 친구', received: '받은 요청', sent: '보낸 요청', add: '친구 추가' };
const done = {
  ACCEPTED: '친구 요청을 수락했어요. 시간표는 기본 비공개이며, 필요할 때 친구별로 공유할 수 있어요.',
  REJECTED: '친구 요청을 거절했어요.',
  CANCEL: '보낸 친구 요청을 취소했어요.',
  REMOVE: '친구 관계를 삭제했어요. 시간표와 친구 공개 로드맵 접근 권한이 회수됐어요.',
};
// 목록을 새로 불러온 뒤 보이므로 다시 확인하라는 안내는 제외
const goneText = view => view === 'friends' ? '이미 삭제된 친구예요.' : '이미 처리된 요청이에요.';
const empty = { items: [], nextCursor: null, loading: true, error: '' };
const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' });

function Confirm({ item, remove, close, confirm, busy, error }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="cm-dialog friend-confirm-dialog" ref={ref} aria-labelledby="friend-confirm"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <div className="friend-stack">
      <h2 id="friend-confirm">{remove ? '친구 관계를 삭제할까요?' : '내 시간표를 공유할까요?'}</h2>
      <div className="friend-confirm-meta">
        <strong>{item.user.label}</strong>
        {!remove && <span className="badge">2026학년도 2학기 시연 시간표</span>}
      </div>
      <p>{remove
        ? '서로 공유하던 시간표와 친구 공개 로드맵에 접근할 수 없게 돼요. 계정과 기존 로드맵, 가져온 복사본은 그대로 남아요.'
        : '이 친구 한 명에게만 내 2026학년도 2학기 시연 시간표를 공개해요. 친구 공개 로드맵 권한과는 별개이며, 언제든 공유를 끌 수 있어요.'}</p>
      {error && <p role="alert" className="cm-danger">{error}</p>}
      <div className="friend-actions friend-dialog-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>
        <button type="button" className={'button' + (remove ? ' friend-remove' : '')} disabled={busy} onClick={confirm}>
          {busy ? '처리 중…' : remove ? '삭제' : '공유 허용'}
        </button>
      </div>
    </div>
  </dialog>;
}

export function FriendRow({ item, disabled, busy, act, viewerId, onSelect }) {
  const { timetableSharing: state, user } = item;
  const select = () => onSelect?.({ viewerId, friendshipId: item.id, label: user.label });
  const summary = sharingSummary(state);
  return <li className="friend-row">
    <div className="friend-info">
      <div className="friend-title-line">
        <strong>{user.label}</strong>
        <span className={'friend-state ' + summary.key}>{summary.badge}</span>
      </div>
      <p className="friend-directions">
        <span className={state.sharingWithFriend ? 'is-on' : 'is-off'}>{summary.mineLabel}</span>
        <span aria-hidden="true">·</span>
        <span className={state.sharedByFriend ? 'is-on' : 'is-off'}>{summary.peerLabel}</span>
        <span aria-hidden="true">·</span>
        <span className={state.canCompare ? 'friend-ready' : ''}>{summary.accessLabel}</span>
      </p>
      {!state.canCompare && <p className="friend-hint">{summary.hint}</p>}
    </div>
    <div className="friend-controls">
      <div className="friend-actions friend-primary-actions">
        {state.canView && !disabled && <Link className="button secondary"
          onClick={select} aria-label={user.label + (state.canCompare ? '님과 시간표 비교' : '님의 시간표 보기')}
          to={'/community/friends/' + item.id + '/timetable'}>
          {state.canCompare ? '시간표 비교' : '친구 시간표'}
        </Link>}
        {!disabled && <Link className="button secondary" to={friendMapsPath(item.id)}
          aria-label={user.label + '님의 로드맵 보기'}
          onClick={select}>로드맵 보기</Link>}
      </div>
      <div className="friend-actions friend-manage-actions">
        <button type="button" className="friend-switch" role="switch" aria-checked={state.sharingWithFriend}
          aria-label={user.label + '에게 내 시간표 공유'} disabled={disabled}
          onClick={() => act(item, state.sharingWithFriend ? 'OFF' : 'ON')}>
          {busy ? '변경 중…' : '내 시간표 공유'}<span />
        </button>
        <button type="button" className="cm-link cm-danger" aria-label={user.label + ' 친구 삭제'} disabled={disabled}
          onClick={() => act(item, 'REMOVE')}>삭제</button>
      </div>
    </div>
  </li>;
}

export function RequestRow({ item, disabled, busy, act }) {
  const statusLabel = item.canAccept ? '받은 요청' : item.canCancel ? '수락 대기 중' : '';
  return <li className="friend-row">
    <div className="friend-info">
      <div className="friend-title-line">
        <strong>{item.user.label}</strong>
        {statusLabel && <span className={'friend-state ' + (item.canAccept ? 'received' : 'sent')}>{statusLabel}</span>}
      </div>
      <p className="friend-directions">
        <time dateTime={item.requestedAt}>{date.format(new Date(item.requestedAt))}</time> 요청
      </p>
    </div>
    <div className="friend-actions friend-request-actions">
      {item.canAccept && <button type="button" className="button" disabled={disabled}
        onClick={() => act(item, 'ACCEPTED')}>{busy ? '처리 중…' : '수락'}</button>}
      {item.canReject && <button type="button" className="button secondary" disabled={disabled}
        onClick={() => act(item, 'REJECTED')}>거절</button>}
      {item.canCancel && <button type="button" className="button secondary" disabled={disabled}
        onClick={() => act(item, 'CANCEL')}>{busy ? '취소 중…' : '요청 취소'}</button>}
    </div>
  </li>;
}

export default function Friends({ auth, viewerId, onSelect }) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const tab = params.get('view');
  const view = Object.hasOwn(views, tab) ? tab : 'friends';
  const [lists, setLists] = useState({});
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const controllers = useRef({});
  const actionController = useRef(null);
  const refreshAfterAction = useRef(false);
  const current = lists[view] ?? empty;
  const busy = busyId !== null;
  const { token, onUnauthenticated } = auth;

  const load = useCallback(async (name, cursor = null, silent = false) => {
    controllers.current[name]?.abort();
    const controller = new AbortController();
    controllers.current[name] = controller;
    const { signal } = controller;
    if (!silent) {
      setLists(prev => ({ ...prev, [name]: { ...(cursor ? prev[name] : empty), loading: true, error: '' } }));
    }
    try {
      const page = await listFriends({ token, onUnauthenticated, signal }, name, cursor);
      if (signal.aborted) return;
      setLists(prev => ({ ...prev, [name]: {
        ...page, items: cursor && prev[name]?.items ? [...prev[name].items, ...page.items] : page.items, loading: false, error: '',
      } }));
    } catch (error) {
      if (!signal.aborted && !silent) setLists(prev => ({ ...prev, [name]: {
        ...(cursor && name !== 'friends' ? prev[name] : empty), loading: false, error: friendError(error),
      } }));
    }
  }, [token, onUnauthenticated]);

  useEffect(() => {
    const pending = controllers.current;
    return () => {
      Object.values(pending).forEach(c => c.abort());
      actionController.current?.abort();
    };
  }, []);

  // 받은 요청 건수는 모든 탭에 표시하므로 어느 탭에서든 함께 조회
  const refresh = useCallback(() => {
    if (view !== 'add') load(view);
    if (view !== 'received') load('received', null, true);
  }, [view, load]);

  useEffect(() => {
    setDialog(null);
    setProblem('');
    refresh();
  }, [refresh]);

  useEffect(() => refreshOnFocus(window, () => {
    if (actionController.current) refreshAfterAction.current = true;
    else refresh();
  }, () => {
    controllers.current.friends?.abort();
    setLists(prev => ({ ...prev, friends: undefined }));
    setNotice('');
  }), [refresh]);

  // 확인 창은 창을 전환해도 유지하고, 그사이 친구 관계가 끝난 경우에만 닫음
  useEffect(() => {
    if (!dialog || busy || !friendGone(lists.friends, dialog.item.id)) return;
    setDialog(null);
    setProblem(goneText('friends'));
  }, [dialog, busy, lists.friends]);

  function invalidate() {
    Object.values(controllers.current).forEach(c => c.abort());
    setLists({});
    load('received', null, true);
  }

  function openList(name, message = '') {
    setNotice(message);
    if (name === view) {
      if (name !== 'add') load(name);
      return;
    }
    setParams({ view: name }, { state });
  }

  async function act(item, action, confirmed = false) {
    if (actionController.current) return;
    setNotice('');
    setProblem('');
    if (!confirmed && (action === 'REMOVE' || action === 'ON')) {
      setDialog({ item, action });
      return;
    }
    const { id } = item;
    const controller = new AbortController();
    actionController.current = controller;
    const options = { ...auth, signal: controller.signal };
    // 확인 창을 연 채 목록을 다시 받는 중이면 처리 전 상태가 늦게 덮어쓰지 않도록 처리 뒤에 다시 조회
    if (current.loading) {
      controllers.current[view]?.abort();
      refreshAfterAction.current = true;
    }
    setBusyId(id);
    try {
      if (action === 'ON' || action === 'OFF') {
        const latest = await sharing(options, id, action === 'ON');
        if (controller.signal.aborted) return;
        setLists(prev => !prev.friends ? prev : { ...prev, friends: { ...prev.friends,
          items: prev.friends.items.map(row => row.id === id ? { ...row, timetableSharing: latest } : row),
        } });
        setNotice(latest.sharingWithFriend
          ? '2026학년도 2학기 시간표를 공유했어요.'
          : '내 시간표 공유를 중지했어요.');
      } else {
        await changeRelation(options, id, action);
        if (controller.signal.aborted) return;
        setLists(prev => !prev[view] ? prev : { ...prev,
          [view]: { ...prev[view], items: prev[view].items.filter(row => row.id !== id) },
        });
        if (action === 'ACCEPTED') openList('friends', done[action]);
        else {
          setNotice(done[action]);
          if (current.items.length === 1 && current.nextCursor) load(view);
        }
      }
      setDialog(null);
    } catch (error) {
      if (controller.signal.aborted) return;
      if ([401, 403, 404, 409].includes(error.status)) {
        setDialog(null);
        load(view);
      }
      setProblem([404, 409].includes(error.status) ? goneText(view) : friendError(error));
    } finally {
      actionController.current = null;
      setBusyId(null);
      if (refreshAfterAction.current && !controller.signal.aborted) {
        refreshAfterAction.current = false;
        refresh();
      }
    }
  }

  const receivedCount = countLabel(lists.received);
  const Row = view === 'friends' ? FriendRow : RequestRow;
  return <>
    <header className="cm-head friend-head">
      <div>
        <Link className="cm-back" to={{ pathname: '/community', search: state?.boardSearch }}>← 커뮤니티</Link>
        <h1 tabIndex={-1}>친구 관리</h1>
      </div>
      <div className="friend-actions">
        <Link className="button secondary" to="/community/friends/timetable">내 시간표</Link>
        <button type="button" className={'button' + (view === 'received' || view === 'add' ? ' secondary' : '')} disabled={busy} aria-pressed={view === 'add'} onClick={() => openList('add')}>친구 추가</button>
      </div>
    </header>
    <div className="friend-tabs" role="group" aria-label="친구 목록 선택">
      {['friends', 'received', 'sent'].map(name => <button key={name} type="button" disabled={busy}
        aria-pressed={name === view} onClick={() => openList(name)}>{views[name]}{name === 'received' && receivedCount && <span
          className="friend-tab-count is-alert" aria-label={receivedCount + '건'}>{receivedCount}</span>}</button>)}
    </div>
    {view === 'friends' && receivedCount && !notice && <div className="friend-pending-banner" role="status">
      <span>확인할 받은 친구 요청이 <strong>{receivedCount}건</strong> 있어요.</span>
      <button type="button" className="cm-link" disabled={busy} onClick={() => openList('received')}>받은 요청 보기 →</button>
    </div>}
    {notice && <p role="status" className="callout friend-notice">{notice}</p>}
    {problem && !dialog && <p role="alert" className="cm-danger friend-alert">{problem}</p>}
    {view === 'add' ? <FriendInvite auth={auth} openList={openList} invalidate={invalidate} />
      : <section className="panel friend-stack" aria-label={views[view]}>
        {view === 'friends' && <p className="friend-policy">2026학년도 2학기 시연 시간표 · 시간표는 친구별로 개별 공유하며 친구 공개 로드맵과 별개예요.</p>}
        {view === 'received' && <p className="friend-policy">수락해도 비공개 로드맵은 볼 수 없어요. 시간표는 별도로 공유해야 해요.</p>}
        {view === 'sent' && <p className="friend-policy">상대방이 수락하면 ‘내 친구’ 목록에 표시돼요. 수락 전에는 언제든 취소할 수 있어요.</p>}
        {current.items.length > 0 && <ul className="friend-list">
          {current.items.map(item => <Row key={item.id} viewerId={viewerId} onSelect={onSelect} item={item}
            disabled={busy || current.loading} busy={busyId === item.id} act={act} />)}
        </ul>}
        {current.loading ? <p role="status">목록을 불러오는 중…</p>
          : current.error ? <div role="alert" className="friend-empty">
            <p>{current.error}</p>
            <button type="button" className="button secondary" onClick={() => load(view, current.nextCursor)}>다시 시도</button>
          </div>
          : !current.items.length ? <div className="friend-empty">
            {view === 'friends' ? <>
              <strong>아직 등록된 친구가 없어요.</strong>
              <p>초대 코드를 주고받아 친구를 추가하면 시간표 비교와 친구 공개 로드맵을 이용할 수 있어요.</p>
              <button type="button" className="button secondary" onClick={() => openList('add')}>친구 추가</button>
            </> : view === 'received' ? <>
              <strong>받은 친구 요청이 없어요.</strong>
              <p>내 초대 코드를 공유하면 친구가 요청을 보낼 수 있어요.</p>
              <button type="button" className="button secondary" onClick={() => openList('add')}>내 초대 코드 보기</button>
            </> : <>
              <strong>보낸 친구 요청이 없어요.</strong>
              <p>친구에게 받은 22자 초대 코드로 요청을 보낼 수 있어요.</p>
              <button type="button" className="button secondary" onClick={() => openList('add')}>초대 코드 입력</button>
            </>}
          </div> : current.nextCursor && <button type="button" className="button secondary" disabled={busy}
            onClick={() => load(view, current.nextCursor)}>더보기</button>}
      </section>}
    {dialog && <Confirm item={dialog.item} remove={dialog.action === 'REMOVE'} busy={busy} error={problem}
      close={() => { setDialog(null); setProblem(''); }} confirm={() => act(dialog.item, dialog.action, true)} />}
  </>;
}
