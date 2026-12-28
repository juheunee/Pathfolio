import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import FriendInvite from '../components/FriendInvite.jsx';
import { changeRelation, comparison, friendError, listFriends, refreshOnFocus, sharing } from '../friendsApi.js';
import { friendMapsPath } from '../friendRoadmaps.js';
import './friends.css';

const views = { friends: '내 친구', received: '받은 요청', sent: '보낸 요청', add: '친구 추가' };
const done = {
  ACCEPTED: '친구 요청을 수락했어요. 시간표는 서로 공유하지 않는 상태예요.',
  REJECTED: '친구 요청을 거절했어요.',
  CANCEL: '친구 요청을 취소했어요.',
  REMOVE: '친구 관계를 삭제했어요.',
};
const empty = { items: [], nextCursor: null, loading: true, error: '' };
const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' });

function Confirm({ item, remove, close, confirm, busy, error }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="cm-dialog" ref={ref} aria-labelledby="friend-confirm"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <div className="friend-stack">
      <h2 id="friend-confirm">{remove ? '친구 관계를 삭제할까요?' : '내 시간표를 공유할까요?'}</h2>
      <strong>{item.user.label}</strong>
      <p>{remove
        ? '서로 공유하던 시간표와 친구 공개 로드맵에 접근할 수 없게 돼요. 계정과 기존 로드맵, 가져온 복사본은 그대로 남아요.'
        : '상대가 공유하지 않아도 이 친구는 내 2026학년도 2학기 시연 시간표를 볼 수 있어요. 언제든 공유를 끌 수 있어요.'}</p>
      {error && <p role="alert" className="cm-danger">{error}</p>}
      <div className="friend-actions">
        <button className="button secondary" disabled={busy} onClick={close}>취소</button>
        <button className={'button' + (remove ? ' friend-remove' : '')} disabled={busy} onClick={confirm}>
          {remove ? '친구 삭제' : '공유 허용'}
        </button>
      </div>
    </div>
  </dialog>;
}

export function FriendRow({ item, disabled, act, viewerId }) {
  const { timetableSharing: state, user } = item;
  return <li className="friend-row">
    <div>
      <div className="friend-actions">
        <strong>{user.label}</strong>
        {!disabled && <Link className="button secondary" to={friendMapsPath(item.id)}
          state={{ viewerId, friendshipId: item.id, label: user.label }}>로드맵 보기</Link>}
      </div>
      <p>상대방 {state.sharedByFriend ? '공유 중' : '미공유'} · 시간표 조회 {state.canView ? '가능' : '불가'}</p>
      <p className={state.canCompare ? 'friend-ready' : ''}>{comparison(state)}</p>
    </div>
    <div className="friend-actions">
      {state.canView && !disabled && <Link className="button secondary" to={'/community/friends/' + item.id + '/timetable'}>
        {state.canCompare ? '시간표 비교' : '친구 시간표'}
      </Link>}
      <button className="friend-switch" role="switch" aria-checked={state.sharingWithFriend}
        aria-label={user.label + '에게 내 시간표 공유'} disabled={disabled}
        onClick={() => act(item, state.sharingWithFriend ? 'OFF' : 'ON')}>내 시간표 공유<span /></button>
      <button className="cm-link cm-danger" disabled={disabled} onClick={() => act(item, 'REMOVE')}>친구 삭제</button>
    </div>
  </li>;
}

export function RequestRow({ item, disabled, act }) {
  return <li className="friend-row">
    <div><strong>{item.user.label}</strong>
      <p><time dateTime={item.requestedAt}>{date.format(new Date(item.requestedAt))}</time> 요청
        {item.canCancel && ' · 수락 대기 중'}</p>
    </div>
    <div className="friend-actions">
      {item.canAccept && <button className="button" disabled={disabled} onClick={() => act(item, 'ACCEPTED')}>수락</button>}
      {item.canReject && <button className="button secondary" disabled={disabled} onClick={() => act(item, 'REJECTED')}>거절</button>}
      {item.canCancel && <button className="button secondary" disabled={disabled} onClick={() => act(item, 'CANCEL')}>요청 취소</button>}
    </div>
  </li>;
}

export default function Friends({ auth, viewerId }) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const tab = params.get('view');
  const view = Object.hasOwn(views, tab) ? tab : 'friends';
  const [lists, setLists] = useState({});
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const controllers = useRef({});
  const actionController = useRef(null);
  const current = lists[view] ?? empty;
  const { token, onUnauthenticated } = auth;

  const load = useCallback(async (name, cursor = null) => {
    controllers.current[name]?.abort();
    const controller = new AbortController();
    controllers.current[name] = controller;
    const { signal } = controller;
    setLists(prev => ({ ...prev, [name]: { ...(cursor ? prev[name] : empty), loading: true, error: '' } }));
    try {
      const page = await listFriends({ token, onUnauthenticated, signal }, name, cursor);
      if (signal.aborted) return;
      setLists(prev => ({ ...prev, [name]: {
        ...page, items: cursor ? [...prev[name].items, ...page.items] : page.items, loading: false, error: '',
      } }));
    } catch (error) {
      if (!signal.aborted) setLists(prev => ({ ...prev, [name]: {
        ...(cursor ? prev[name] : empty), loading: false, error: friendError(error),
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

  useEffect(() => {
    setDialog(null);
    setProblem('');
    if (view !== 'add') load(view);
  }, [view, load]);

  useEffect(() => {
    if (view === 'add') return;
    return refreshOnFocus(window, () => {
      if (!actionController.current) load(view);
    });
  }, [view, load]);

  function invalidate() {
    Object.values(controllers.current).forEach(c => c.abort());
    setLists({});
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
    setBusy(true);
    try {
      if (action === 'ON' || action === 'OFF') {
        const latest = await sharing(options, id, action === 'ON');
        if (controller.signal.aborted) return;
        setLists(prev => !prev.friends ? prev : { ...prev, friends: { ...prev.friends,
          items: prev.friends.items.map(row => row.id === id ? { ...row, timetableSharing: latest } : row),
        } });
        setNotice(latest.sharingWithFriend ? '시간표를 공유했어요.' : '시간표 공유를 중지했어요.');
      } else {
        await changeRelation(options, id, action);
        if (controller.signal.aborted) return;
        setLists(prev => {
          const next = { ...prev, [view]: { ...prev[view], items: prev[view].items.filter(row => row.id !== id) } };
          if (action === 'ACCEPTED' && !next.friends?.loading) delete next.friends;
          return next;
        });
        setNotice(done[action]);
        if (current.items.length === 1 && current.nextCursor) load(view);
      }
      setDialog(null);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.status === 404 || error.status === 409) {
        setDialog(null);
        load(view);
      }
      setProblem(friendError(error));
    } finally {
      actionController.current = null;
      setBusy(false);
    }
  }

  const Row = view === 'friends' ? FriendRow : RequestRow;
  return <>
    <header className="cm-head">
      <div><Link className="cm-back" to={{ pathname: '/community', search: state?.boardSearch }}>← 커뮤니티</Link>
        <h1 tabIndex={-1}>친구 관리</h1></div>
      <div className="friend-actions">
        <Link className="button secondary" to="/community/friends/timetable">내 시간표</Link>
        <button className="button" disabled={busy} aria-pressed={view === 'add'} onClick={() => openList('add')}>친구 추가</button>
      </div>
    </header>
    <div className="friend-tabs" role="group" aria-label="친구 목록 선택">
      {['friends', 'received', 'sent'].map(name => <button key={name} disabled={busy}
        aria-pressed={name === view} onClick={() => openList(name)}>{views[name]}</button>)}
    </div>
    {notice && <p role="status" className="friend-ready">{notice}</p>}
    {problem && !dialog && <p role="alert" className="cm-danger">{problem}</p>}
    {view === 'add' ? <FriendInvite auth={auth} openList={openList} invalidate={invalidate} />
      : <section className="panel friend-stack" aria-label={views[view]}>
        {view === 'friends' && <p>2026학년도 2학기 시연 시간표 · 공유는 친구별로 설정해요.</p>}
        {view === 'received' && <p>수락해도 비공개 로드맵은 볼 수 없어요. 시간표는 별도로 공유해야 해요.</p>}
        {current.items.length > 0 && <ul className="friend-list">
          {current.items.map(item => <Row key={item.id} viewerId={viewerId} item={item} disabled={busy || current.loading} act={act} />)}
        </ul>}
        {current.loading ? <p role="status">목록을 불러오는 중…</p>
          : current.error ? <div role="alert"><p>{current.error}</p>
            <button className="button secondary" onClick={() => load(view, current.nextCursor)}>다시 시도</button></div>
          : !current.items.length ? <div className="friend-empty">
            {view === 'friends' ? <>
              <strong>아직 등록된 친구가 없어요.</strong><p>초대 코드를 주고받아 친구를 추가해 보세요.</p>
              <button className="button secondary" onClick={() => openList('add')}>친구 추가</button>
            </> : <p>{views[view]}이 없어요.</p>}
          </div> : current.nextCursor && <button className="button secondary" disabled={busy}
            onClick={() => load(view, current.nextCursor)}>더보기</button>}
      </section>}
    {dialog && <Confirm item={dialog.item} remove={dialog.action === 'REMOVE'} busy={busy} error={problem}
      close={() => { setDialog(null); setProblem(''); }} confirm={() => act(dialog.item, dialog.action, true)} />}
  </>;
}
