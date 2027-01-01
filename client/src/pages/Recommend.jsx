import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { combinationLabel } from '../trackInfo.js';
import { clearSavedResult, getHollandQuestions, loadSavedResult, recommendationRequest, recommendTracks, saveResult, toggleKeyword } from '../hollandApi.js';
import { rememberTracks } from '../newRoadmap.js';
import './recommend.css';

// S-04 홀랜드 검사, S-05 추천 결과(RECO-01). 공식 진단이 아니라 팀 매핑표(riasec-map-v4) 규칙으로 계산
// 결과는 DB 에 저장하지 않고 이 브라우저에만 계정별로 보관(팀 결정)

const SCALE_LABELS = { 1: '전혀 아니다', 2: '아니다', 3: '보통', 4: '그렇다', 5: '매우 그렇다' };

function Keywords({ meta, value, onChange }) {
  return <fieldset className="rc-keywords">
    <legend>관심 분야 (선택, 최대 {meta.maxKeywords}개)</legend>
    {meta.keywords.map(k => <label key={k.code}>
      <input type="checkbox" checked={value.includes(k.code)}
        disabled={!value.includes(k.code) && value.length >= meta.maxKeywords}
        onChange={() => onChange(toggleKeyword(value, k.code, meta.maxKeywords))} />{k.label}
    </label>)}
  </fieldset>;
}

function Questionnaire({ meta, answers, setAnswer }) {
  const done = meta.questions.filter(q => answers[q.id]).length;
  return <section className="panel">
    <div className="split"><h2>12문항 검사</h2><span className="badge">{done} / {meta.questions.length}</span></div>
    <p className="rc-hint">{meta.scale.hint}</p>
    <ol className="rc-questions">{meta.questions.map(q => <li key={q.id}>
      <fieldset>
        <legend>{q.text}</legend>
        <div className="rc-scale">{Array.from({ length: meta.scale.max - meta.scale.min + 1 }, (_, i) => meta.scale.min + i).map(n =>
          <label key={n}><input type="radio" name={q.id} value={n} checked={answers[q.id] === n}
            onChange={() => setAnswer(q.id, n)} /><span>{n}</span><small>{SCALE_LABELS[n] ?? ''}</small></label>)}
        </div>
      </fieldset>
    </li>)}</ol>
  </section>;
}

function DirectTypes({ meta, value, onChange }) {
  const pick = rank => e => { const next = [...value]; next[rank] = e.target.value; onChange(next); };
  return <section className="panel">
    <h2>유형 직접 선택</h2>
    <p className="rc-hint">고용24 직업선호도검사 결과가 있으면 상위 2개 유형을 순서대로 고르세요.</p>
    <div className="rc-direct">{['1순위', '2순위'].map((label, rank) => <label key={label}>{label}
      <select value={value[rank] ?? ''} onChange={pick(rank)}>
        <option value="">유형 선택</option>
        {meta.types.map(t => <option key={t.code} value={t.code} disabled={value[1 - rank] === t.code}>{t.label} ({t.code})</option>)}
      </select>
    </label>)}</div>
  </section>;
}

function TrackCard({ role, track }) {
  return <div className="rc-track">
    <small>{role}</small>
    <h3><Link to={'/tracks/' + track.id}>{track.name}</Link></h3>
    <p>{track.department.collegeName} · {track.department.name}</p>
    <p>{track.reason}{track.keywordBonus && <span className="badge">관심 분야 반영</span>}</p>
  </div>;
}

function Result({ result, savedAt, restart }) {
  const { topTypes, typeScores, keywords, recommendation: rec, alternative, unavailableReason, firstTrackScope, externalTest, notice } = result;
  return <>
    <section className="panel rc-result" aria-live="polite">
      <div className="split"><h2>나의 상위 유형</h2>
        <button type="button" className="button secondary" onClick={restart}>다시 검사하기</button></div>
      <p className="rc-types">{topTypes.map(t => <span key={t.code} className="rc-type">
        {t.rank}순위 <b>{t.label}({t.code})</b>{t.score != null && <small> {t.score}점</small>}</span>)}</p>
      {typeScores && <ul className="rc-scores" aria-label="유형별 점수">{Object.entries(typeScores).map(([code, score]) =>
        <li key={code}><span>{code}</span><meter min="2" max="10" value={score} aria-label={code + ' ' + score + '점'} /><b>{score}</b></li>)}</ul>}
      {keywords.length > 0 && <p>관심 분야 · {keywords.map(k => k.label).join(', ')}</p>}
    </section>

    <section className="panel">
      <h2>추천 1·2트랙 조합</h2>
      <p className="rc-hint">{firstTrackScope.allColleges ? '1트랙은 전체 트랙에서 골랐어요.' : `1트랙은 입학한 ${firstTrackScope.collegeName} 트랙에서 골랐어요.`}</p>
      {rec ? <>
        <div className="rc-pair">
          <TrackCard role="1트랙" track={rec.primaryTrack} />
          <TrackCard role="2트랙" track={rec.secondaryTrack} />
        </div>
        <p><span className="badge">{combinationLabel(rec.sameDepartment, rec.sameCollege)}</span></p>
        <div className="actions">
          <Link className="button" to={`/tracks/compare?first=${rec.primaryTrack.id}&second=${rec.secondaryTrack.id}`}>이 조합 비교하고 로드맵 만들기</Link>
        </div>
      </> : <p role="status">{unavailableReason}</p>}
      {alternative && <div className="rc-alt">
        <h3>{alternative.label}</h3>
        <p><Link to={'/tracks/' + alternative.track.id}>{alternative.track.name}</Link> · {alternative.track.reason}</p>
      </div>}
    </section>

    <section className="panel rc-external">
      <h2>더 정확하게 알아보려면</h2>
      <p>{externalTest.guide}</p>
      <a href={externalTest.url} target="_blank" rel="noreferrer">{externalTest.label} ↗</a>
    </section>
    <p className="rc-hint"><small>{notice}{savedAt && ` · 이 브라우저에만 보관한 결과(${new Date(savedAt).toLocaleDateString('ko-KR')})`}</small></p>
  </>;
}

export default function Recommend({ profile, token, onUnauthenticated }) {
  const [meta, setMeta] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saved, setSaved] = useState(() => loadSavedResult(profile.id));
  const [form, setForm] = useState({ method: 'QUESTIONNAIRE', answers: {}, selectedTypes: [], keywords: [] });
  const [state, setState] = useState({ status: 'idle' });
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    getHollandQuestions({ token, onUnauthenticated }).then(data => { if (active) setMeta(data); })
      .catch(error => { if (active && error.status !== 401) setLoadError(error.message); });
    return () => { active = false; request.current?.abort(); };
  }, [token, onUnauthenticated]);

  // 지금 보고 있는 추천 조합을 로드맵 만들기 창의 첫 선택으로 보관
  useEffect(() => {
    const pair = saved?.result.recommendation;
    if (pair) rememberTracks(profile.id, pair.primaryTrack.id, pair.secondaryTrack.id);
  }, [profile.id, saved]);

  const body = meta && recommendationRequest(form, meta.questions);
  const update = patch => setForm(f => ({ ...f, ...patch }));

  const submit = e => {
    e.preventDefault();
    if (!body) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'loading' });
    recommendTracks({ token, onUnauthenticated }, body, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      saveResult(profile.id, result);
      setSaved(loadSavedResult(profile.id) ?? { savedAt: null, result });
      setState({ status: 'idle' });
      window.scrollTo?.({ top: 0 });
    }).catch(error => {
      if (!controller.signal.aborted && error.status !== 401) setState({ status: 'error', message: error.message });
    });
  };

  const restart = () => {
    clearSavedResult(profile.id);
    setSaved(null);
    setForm({ method: 'QUESTIONNAIRE', answers: {}, selectedTypes: [], keywords: [] });
  };

  return <div className="recommend">
    <PageTitle title="나에게 맞는 트랙 찾기" />
    {saved ? <Result result={saved.result} savedAt={saved.savedAt} restart={restart} /> : <>
      <p className="callout">홀랜드(RIASEC) 6유형으로 흥미를 알아보고 1·2트랙 조합을 추천해요. 공식 진단이 아니며 결과는 이 브라우저에만 보관돼요.</p>
      {loadError && <p role="alert" className="panel form-error">문항을 불러오지 못했어요 · {loadError}</p>}
      {!meta && !loadError && <p role="status">문항 불러오는 중…</p>}
      {meta && <form className="rc-form" onSubmit={submit}>
        <div className="view-controls" role="group" aria-label="검사 방식">
          <button type="button" aria-pressed={form.method === 'QUESTIONNAIRE'} onClick={() => update({ method: 'QUESTIONNAIRE' })}>12문항 검사</button>
          <button type="button" aria-pressed={form.method === 'DIRECT'} onClick={() => update({ method: 'DIRECT' })}>유형 직접 선택</button>
        </div>
        {form.method === 'QUESTIONNAIRE'
          ? <Questionnaire meta={meta} answers={form.answers} setAnswer={(id, n) => update({ answers: { ...form.answers, [id]: n } })} />
          : <DirectTypes meta={meta} value={form.selectedTypes} onChange={selectedTypes => update({ selectedTypes })} />}
        <section className="panel"><Keywords meta={meta} value={form.keywords} onChange={keywords => update({ keywords })} /></section>
        {state.status === 'error' && <p role="alert" className="form-error">{state.message}</p>}
        <button className="button" disabled={!body || state.status === 'loading'}>
          {state.status === 'loading' ? '추천 계산 중…' : body ? '추천 받기' : form.method === 'DIRECT' ? '유형 2개를 골라 주세요' : '모든 문항에 답해 주세요'}</button>
      </form>}
    </>}
  </div>;
}
