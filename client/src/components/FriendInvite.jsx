import React, { useEffect, useRef, useState } from 'react';
import { friendError, issueInvite, previewInvite, secondsLeft, sendRequest, validCode } from '../friendsApi.js';

function MyCode({ auth }) {
  const [invite, setInvite] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = useRef(null);
  const left = invite && secondsLeft(invite.expiresAt, now);
  const active = left > 0;
  const expiring = active && left <= 180;

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);

  useEffect(() => {
    if (!active) setFeedback(null);
  }, [active]);

  async function issue() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      setInvite(await issueInvite(auth));
      setNow(Date.now());
    } catch (error) {
      setFeedback({ type: 'error', text: friendError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!secondsLeft(invite.expiresAt, Date.now())) return setNow(Date.now());
    try {
      await navigator.clipboard.writeText(invite.inviteCode);
      setFeedback({ type: 'ok', text: '초대 코드를 복사했어요.' });
    } catch {
      field.current?.focus();
      field.current?.select();
      setFeedback({ type: 'error', text: '복사하지 못했어요. 코드를 직접 복사해 주세요.' });
    }
  }

  return <section className="panel friend-stack friend-invite-card">
    <div className="friend-card-head">
      <h2>내 초대 코드</h2>
      {active ? <span role="timer" className={'friend-timer' + (expiring ? ' is-warn' : '')}>
        남은 시간 {Math.floor(left / 60)}분 {String(left % 60).padStart(2, '0')}초
      </span> : <p>{invite ? '코드가 만료됐어요.' : '친구에게 코드를 알려 주면 나에게 요청을 보낼 수 있어요.'}</p>}
    </div>
    {active ? <div className="friend-code-row">
      <input aria-label="내 초대 코드" readOnly ref={field} value={invite.inviteCode}
        onFocus={e => e.target.select()} />
      <button type="button" className="button secondary" onClick={copy}>복사</button>
    </div> : <div className="friend-actions">
      <button type="button" className="button secondary" disabled={busy} onClick={issue}>
        {busy ? '발급 중…' : invite ? '새 코드 발급' : '코드 발급'}
      </button>
    </div>}
    {feedback && <p role={feedback.type === 'error' ? 'alert' : 'status'}
      className={feedback.type === 'error' ? 'cm-danger friend-alert' : 'callout friend-notice'}>{feedback.text}</p>}
  </section>;
}

// 이미 관계가 있는 상대의 안내, 이동 버튼, 이동할 탭
const destinations = {
  SENT: ['이미 친구 요청을 보냈어요.', '보낸 요청', 'sent'],
  RECEIVED: ['이 친구가 먼저 요청을 보냈어요.', '받은 요청', 'received'],
  FRIENDS: ['이미 친구예요.', '내 친구', 'friends'],
};

export default function FriendInvite({ auth, openList, invalidate }) {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  const target = destinations[preview?.relation];
  const trimmed = code.trim();

  async function submit(send) {
    if (pending.current) return;
    setError('');
    if (!validCode(code)) return setError('초대 코드는 22자예요. 다시 확인해 주세요.');
    setBusy(true);
    const controller = new AbortController();
    pending.current = controller;
    const options = { ...auth, signal: controller.signal };
    try {
      if (send) {
        await sendRequest(options, trimmed);
        if (!controller.signal.aborted) openList('sent', '친구 요청을 보냈어요.');
      } else {
        setPreview(await previewInvite(options, trimmed));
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
    <section className="panel friend-stack friend-invite-card">
      <div className="friend-card-head">
        <h2>친구의 초대 코드</h2>
        <p>친구에게 받은 코드를 입력해 주세요.</p>
      </div>
      <form className="friend-code-row" onSubmit={e => { e.preventDefault(); submit(false); }}>
        <input aria-label="친구 초대 코드"
          autoComplete="off" spellCheck={false} autoCapitalize="none" value={code} readOnly={busy}
          onChange={e => { setCode(e.target.value); setPreview(null); setError(''); }} />
        <button type="submit" className={preview ? 'button secondary' : 'button'} disabled={busy || !trimmed}>확인</button>
      </form>
      {error && <p className="cm-danger friend-alert" role="alert">{error}</p>}
      {preview && <div className="friend-preview-card" aria-live="polite">
        <div className="friend-title-line">
          <strong>{preview.user.label}</strong>
        </div>
        {target ? <>
          <p>{target[0]}</p>
          <div className="friend-actions">
            <button type="button" className="button secondary" onClick={() => openList(target[2])}>{target[1]}</button>
          </div>
        </> : preview.relation === 'NONE' && preview.requestable ? <>
          <p>상대가 수락하면 서로의 이름과 친구 공개 로드맵을 볼 수 있어요.</p>
          <div className="friend-actions">
            <button type="button" className="button" disabled={busy} onClick={() => submit(true)}>
              {busy ? '전송 중…' : '친구 요청'}
            </button>
          </div>
        </> : <p>지금은 요청할 수 없어요.</p>}
      </div>}
    </section>
  </div>;
}
