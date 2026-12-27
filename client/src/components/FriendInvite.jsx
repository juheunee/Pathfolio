import React, { useEffect, useRef, useState } from 'react';
import { friendError, issueInvite, previewInvite, secondsLeft, sendRequest, validCode } from '../friendsApi.js';

function MyCode({ auth }) {
  const [invite, setInvite] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef(null);
  const left = invite && secondsLeft(invite.expiresAt, now);
  const active = left > 0;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => {
    if (!active) setMessage('');
  }, [active]);

  async function issue() {
    setBusy(true);
    setMessage('');
    try {
      setInvite(await issueInvite(auth));
      setNow(Date.now());
    } catch (error) {
      setMessage(friendError(error));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!secondsLeft(invite.expiresAt, Date.now())) return setNow(Date.now());
    try {
      await navigator.clipboard.writeText(invite.inviteCode);
      setMessage('초대 코드를 복사했어요.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setMessage('자동 복사가 안 돼요. 코드를 선택해 직접 복사해 주세요.');
    }
  }

  return <section className="panel friend-stack">
    <h2>내 초대 코드 공유</h2>
    {active ? <>
      <input aria-label="내 초대 코드" readOnly ref={field} value={invite.inviteCode} onFocus={e => e.target.select()} />
      <span role="timer">남은 시간 {Math.floor(left / 60)}분 {left % 60}초</span>
    </> : <p>{invite ? '코드가 만료됐어요. 새 코드를 발급해 주세요.' : '발급 후 15분 동안 유효해요. 초대할 친구에게만 알려 주세요.'}</p>}
    <div className="friend-actions">
      {active && <button className="button" disabled={busy} onClick={copy}>코드 복사</button>}
      <button className="button secondary" disabled={busy} onClick={issue}>
        {busy ? '확인 중…' : active ? '코드 재확인' : invite ? '새 코드 발급' : '초대 코드 발급'}
      </button>
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}

const destinations = {
  SENT: ['이미 친구 요청을 보냈어요.', '보낸 요청 확인', 'sent'],
  RECEIVED: ['먼저 받은 친구 요청이 있어요.', '받은 요청 확인', 'received'],
  FRIENDS: ['이미 친구예요.', '내 친구 확인', 'friends'],
};

export default function FriendInvite({ auth, openList, invalidate }) {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  const target = destinations[preview?.relation];

  async function submit(send) {
    if (pending.current) return;
    setError('');
    if (!validCode(code)) return setError('영문, 숫자, - 또는 _로 된 22자 코드를 입력해 주세요.');
    setBusy(true);
    const controller = new AbortController();
    pending.current = controller;
    const options = { ...auth, signal: controller.signal };
    try {
      if (send) {
        await sendRequest(options, code.trim());
        if (!controller.signal.aborted) openList('sent', '친구 요청을 보냈어요.');
      } else {
        setPreview(await previewInvite(options, code.trim()));
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      setPreview(null);
      setError(friendError(e, true));
      if (e.status === 409) invalidate();
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }

  return <div className="friend-panels">
    <MyCode auth={auth} />
    <section className="panel friend-stack">
      <h2>친구 초대 코드 입력</h2>
      <form className="friend-stack" onSubmit={e => { e.preventDefault(); submit(false); }}>
        <input aria-label="친구 초대 코드" placeholder="친구에게 받은 22자 코드" autoComplete="off"
          spellCheck={false} autoCapitalize="none" value={code} readOnly={busy}
          onChange={e => { setCode(e.target.value); setPreview(null); setError(''); }} />
        <button className="button secondary" disabled={busy}>{busy ? '처리 중…' : '상대방 확인'}</button>
      </form>
      {error && <p className="cm-danger" role="alert">{error}</p>}
      {preview && <div className="friend-stack" aria-live="polite">
        <strong>{preview.user.label}</strong>
        {target ? <>
          <p>{target[0]}</p>
          <button className="button" onClick={() => openList(target[2])}>{target[1]}</button>
        </> : preview.relation === 'NONE' && preview.requestable
          ? <button className="button" disabled={busy} onClick={() => submit(true)}>친구 요청</button>
          : <p>지금은 요청할 수 없어요.</p>}
      </div>}
    </section>
  </div>;
}
