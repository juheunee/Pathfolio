import React, { useEffect, useState } from 'react';
import './insights.css';
import { getRoadmap } from '../api.js';
import { goalKinds } from '../roadmapPlans.js';
import { addSuggestion, getMilestoneSuggestions, hiddenText, withoutExisting } from '../insightsApi.js';
import { SAMPLE_NOTE } from '../siteNotice.js';
import Tip from './Tip.jsx';

// ROAD-04 선배 목표 추천: 로드맵의 희망 직무와 같은 졸업생들이 많이 넣은 졸업 후 목표. 누르면 내 로드맵에 추가
export default function MilestoneSuggestions({ roadmapId, job, goals, refresh, token, onUnauthenticated }) {
  const [state, setState] = useState({ status: 'loading' });
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const auth = { token, onUnauthenticated };

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    getMilestoneSuggestions({ token, onUnauthenticated }, job.id).then(data => {
      if (active) setState({ status: 'ready', data });
    }).catch(e => { if (active && e.status !== 401) setState({ status: 'error', message: e.message }); });
    return () => { active = false; };
  }, [job.id, token, onUnauthenticated]);

  async function add(m) {
    setBusy(m.title);
    setError('');
    try {
      await addSuggestion(auth, roadmapId, m);
      refresh(await getRoadmap(token, roadmapId, onUnauthenticated), `'${m.title}'을(를) ${m.yearAfterGraduation}년차 목표에 추가했어요.`);
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const data = state.data;
  const items = data ? withoutExisting(data.items, goals) : [];
  return <section className="panel insight" aria-labelledby="milestone-suggestions-title">
    <h2 id="milestone-suggestions-title"><Tip text="희망 직무가 같은 졸업생들이 공개한 대표 로드맵에서 여러 명이 넣은 목표예요.">'{job.name}' 선배들의 목표</Tip></h2>
    {state.status === 'loading' && <p role="status">불러오는 중…</p>}
    {state.status === 'error' && <p role="alert" className="form-error">{state.message}</p>}
    {data && (data.isHidden ? <p className="empty">{hiddenText(data.minSample, '공개한 같은 희망 직무 졸업생', '명')}</p>
      : items.length === 0 ? <p className="empty">선배들의 목표가 이미 내 로드맵에 모두 있어요.</p>
      : <ul className="insight-goals">{items.map(m => <li key={m.kind + m.title}>
        <span className="badge">{goalKinds[m.kind] ?? m.kind}</span>
        <strong>{m.title}</strong>
        <small>{m.yearAfterGraduation}년차, 졸업생 {data.alumniCount}명 중 {m.count}명</small>
        <button type="button" className="button secondary" aria-label={m.title + ' 추가'} disabled={busy !== null} onClick={() => add(m)}>
          {busy === m.title ? '추가 중…' : '추가'}</button>
      </li>)}</ul>)}
    {error && <p role="alert" className="form-error">{error}</p>}
    {data?.isSample && <p className="sample-notice">{SAMPLE_NOTE}</p>}
  </section>;
}
