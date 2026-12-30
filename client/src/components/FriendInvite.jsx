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
      setFeedback({ type: 'ok', text: '초대 코드를 복사했어요. 친구에게 전달해 주세요.' });
    } catch {
      field.current?.focus();
      field.current?.select();
      setFeedback({ type: 'error', text: '자동 복사가 안 돼요. 코드를 선택해 직접 복사해 주세요.' });
    }
  }

  return <section className="panel friend-stack friend-invite-card">
    <div className="friend-card-head">
      <span className="friend-step">내 코드 보내기</span>
      <h2>내 초대 코드 공유하기</h2>
      <p>발급 후 15분 동안 유효해요. 초대할 친구에게만 알려 주세요.</p>
    </div>
    {active ? <div className="friend-code-box">
      <div className="friend-code-meta">
        <span>현재 유효한 코드</span>
        <span role="timer" className={'friend-timer' + (expiring ? ' is-warn' : '')}>
          남은 시간 {Math.floor(left / 60)}분 {String(left % 60).padStart(2, '0')}초
        </span>
      </div>
      <input aria-label="내 초대 코드" readOnly ref={field} value={invite.inviteCode}
        onFocus={e => e.target.select()} />
      <p className="friend-hint">유효 시간 동안은 같은 코드가 유지되며, 만료 후 새로 발급할 수 있어요.</p>
    </div> : <p className={'friend-code-empty' + (invite ? ' is-expired' : '')}>
      {invite ? '코드가 만료됐어요. 새 코드를 발급해 주세요.' : '아직 발급된 코드가 없어요. 버튼을 눌러 초대 코드를 생성해 보세요.'}
    </p>}
    <div className="friend-actions">
      {active && <button type="button" className="button" disabled={busy} onClick={copy}>코드 복사</button>}
      <button type="button" className={active ? 'button secondary' : 'button'} disabled={busy} onClick={issue}>
        {busy ? '확인 중…' : active ? '코드 재확인' : invite ? '새 코드 발급' : '초대 코드 발급'}
      </button>
    </div>
    {feedback && <p role={feedback.type === 'error' ? 'alert' : 'status'}
      className={feedback.type === 'error' ? 'cm-danger friend-alert' : 'callout friend-notice'}>{feedback.text}</p>}
  </section>;
}

const destinations = {
  SENT: ['보낸 요청 있음', '이미 친구 요청을 보냈어요.', '보낸 요청 확인', 'sent'],
  RECEIVED: ['받은 요청 있음', '먼저 받은 친구 요청이 있어요.', '받은 요청 확인', 'received'],
  FRIENDS: ['이미 친구', '이미 등록된 친구예요.', '내 친구 확인', 'friends'],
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
  const ready = validCode(code);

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
        await sendRequest(options, trimmed);
        if (!controller.signal.aborted) openList('sent', '친구 요청을 보냈어요. 상대방이 수락하면 내 친구에 표시돼요.');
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
        <span className="friend-step">코드 입력하기</span>
        <h2>받은 초대 코드로 친구 추가하기</h2>
        <p>친구에게 받은 22자 코드를 입력해 상대방을 확인한 뒤 요청을 보내세요.</p>
      </div>
      <form className="friend-stack" onSubmit={e => { e.preventDefault(); submit(false); }}>
        <div className="friend-input-wrap">
          <div className="friend-code-meta">
            <label htmlFor="friend-invite-input">초대 코드 (22자)</label>
            <span className={'friend-char-count' + (ready ? ' is-ready' : '')}>{trimmed.length}/22자</span>
          </div>
          <input id="friend-invite-input" aria-label="친구 초대 코드" placeholder="친구에게 받은 22자 코드 입력"
            autoComplete="off" spellCheck={false} autoCapitalize="none" value={code} readOnly={busy}
            onChange={e => { setCode(e.target.value); setPreview(null); setError(''); }} />
        </div>
        <div className="friend-actions">
          <button type="submit" className={preview ? 'button secondary' : 'button'} disabled={busy}>
            {busy ? '확인 중…' : '상대방 확인'}
          </button>
          {code && !busy && <button type="button" className="cm-link" onClick={() => {
            setCode(''); setPreview(null); setError('');
          }}>지우기</button>}
        </div>
      </form>
      {error && <p className="cm-danger friend-alert" role="alert">{error}</p>}
      {preview && <div className="friend-preview-card" aria-live="polite">
        <div className="friend-title-line">
          <strong>{preview.user.label}</strong>
          <span className={'friend-state ' + (target ? 'mineOnly' : preview.requestable ? 'mutual' : 'none')}>
            {target ? target[0] : preview.requestable ? '요청 가능' : '요청 불가'}
          </span>
        </div>
        {target ? <>
          <p>{target[1]}</p>
          <div className="friend-actions">
            <button type="button" className="button secondary" onClick={() => openList(target[3])}>{target[2]}</button>
          </div>
        </> : preview.relation === 'NONE' && preview.requestable ? <>
          <p>친구 요청을 보내면 상대방 수락 후 로드맵과 시간표 공유를 이용할 수 있어요.</p>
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
