import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import Logo from '../components/Logo.jsx';
import PageTitle from '../components/PageTitle.jsx';

export default function Login({ signIn, notice }) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  const location = useLocation();

  useEffect(() => { document.title = '로그인 · Pathfolio'; }, []);

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setError('');
    try {
      await signIn(loginId, password, location.state?.from);
    } catch (failure) {
      if (failure.status === 401) setError('아이디 또는 비밀번호를 확인해 주세요.');
      else if (failure.code === 'NETWORK_ERROR') setError(failure.message);
      else if (failure.code === 'PROFILE_FAILED') setError(failure.message);
      else setError(failure.message ?? '로그인하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  return <main className="login-main login-page">
    <Logo />
    <section className="panel login-panel">
      <PageTitle title="로그인" />
      {notice && <p className="callout" role="status">{notice}</p>}
      <form onSubmit={submit}>
        <label htmlFor="login-id">아이디</label>
        <input id="login-id" autoComplete="username" value={loginId}
          onChange={event => setLoginId(event.target.value)} required />
        <label htmlFor="login-password">비밀번호</label>
        <input id="login-password" type="password" autoComplete="current-password" value={password}
          onChange={event => setPassword(event.target.value)} required />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={submitting}>
          {submitting ? '확인 중…' : '로그인'}
        </button>
      </form>
      <p className="login-note">사전 등록된 계정만 이용할 수 있어요.</p>
    </section>
  </main>;
}
