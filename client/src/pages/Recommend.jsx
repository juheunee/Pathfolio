import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { combinationLabel } from '../trackInfo.js';
import { clearSavedResult, getHollandQuestions, loadSavedResult, recommendationRequest, recommendTracks, saveResult, sortedScores, toggleKeyword, TYPE_HELP } from '../hollandApi.js';
import { NEW_ROADMAP_LINK, rememberTracks } from '../newRoadmap.js';
import NewRoadmapDialog from '../components/NewRoadmapDialog.jsx';
import Tip from '../components/Tip.jsx';
import './recommend.css';

// S-04 홀랜드 검사, S-05 추천 결과(RECO-01). 공식 진단이 아니라 팀 매핑표(riasec-map-v4) 규칙으로 계산
// 결과는 DB 에 저장하지 않고 이 브라우저에만 계정별로 보관(팀 결정)

const SCALE_LABELS = { 1: '전혀 아니다', 2: '아니다', 3: '보통', 4: '그렇다', 5: '매우 그렇다' };

function Keywords({ meta, value, onChange }) {
  return <fieldset className="rc-keywords">
    <legend>관심 분야 <small className="muted">선택, 최대 {meta.maxKeywords}개</small></legend>
    {meta.keywords.map(k => <label key={k.code}>
      <input type="checkbox" checked={value.includes(k.code)}
        disabled={!value.includes(k.code) && value.length >= meta.maxKeywords}
        onChange={() => onChange(toggleKeyword(value, k.code, meta.maxKeywords))} />{k.label}
    </label>)}
  </fieldset>;
}

function Questionnaire({ meta, answers, setAnswer }) {
  const done = meta.questions.filter(q => answers[q.id]).length;
  return <section className="panel rc-test">
    {/* 문항이 길어도 얼마나 답했는지 보이도록 위쪽에 고정 */}
    <div className="rc-progress">
      <span className="credit-bar" aria-hidden="true"><span style={{ width: done / meta.questions.length * 100 + '%' }} /></span>
      <b role="status">{done} / {meta.questions.length}</b>
    </div>
    <ol className="rc-questions">{meta.questions.map((q, i) => <li key={q.id}>
      <fieldset aria-labelledby={'rc-' + q.id}>
        <div id={'rc-' + q.id} className="rc-question"><b>{i + 1}</b><span>{q.text}</span></div>
        <div className="rc-scale">{Object.entries(SCALE_LABELS).map(([n, label]) =>
          <label key={n}><input type="radio" name={q.id} value={n} checked={answers[q.id] === Number(n)}
            onChange={() => setAnswer(q.id, Number(n))} />{label}</label>)}
        </div>
      </fieldset>
    </li>)}</ol>
  </section>;
}

// 공식 검사로 이어 주는 링크. 검사 방법과 걸리는 시간은 말풍선에 표시
const OfficialTest = ({ test }) => <Tip text={test.guide}><a href={test.url} target="_blank" rel="noreferrer">{test.label}</a></Tip>;

function DirectTypes({ meta, value, onChange }) {
  const pick = rank => e => { const next = [...value]; next[rank] = e.target.value; onChange(next); };
  return <section className="panel">
    <p><OfficialTest test={meta.externalTest} /> 결과에서 점수가 높은 유형 2개를 골라 주세요.</p>
    <div className="rc-direct">{['1순위', '2순위'].map((label, rank) => <label key={label} className="field">{label}
      <select value={value[rank] ?? ''} onChange={pick(rank)}>
        <option value="">유형 선택</option>
        {meta.types.map(t => <option key={t.code} value={t.code} disabled={value[1 - rank] === t.code}>{t.label}({t.code})</option>)}
      </select>
    </label>)}</div>
  </section>;
}

function TrackCard({ role, track }) {
  return <div className="rc-track">
    <small>{role}</small>
    <h3><Link to={'/tracks/' + track.id}>{track.name}</Link></h3>
    <p className="muted">{track.department.collegeName} {track.department.name}</p>
    <p>{track.reason}.</p>
    {track.keywordBonus && <span className="badge">관심 분야 반영</span>}
  </div>;
}

function Result({ result, savedAt, restart }) {
  const { topTypes, typeScores, keywords, recommendation: rec, alternative, unavailableReason, firstTrackScope, externalTest } = result;
  return <>
    <section className="panel" aria-live="polite">
      <div className="split"><h2>추천 트랙 조합</h2>
        {rec && <span className="badge">{combinationLabel(rec.sameDepartment, rec.sameCollege)}</span>}</div>
      {rec ? <>
        <div className="rc-pair">
          <TrackCard role={firstTrackScope.allColleges ? '1트랙'
            : <Tip text={`입학한 ${firstTrackScope.collegeName}의 트랙에서 골랐어요.`}>1트랙</Tip>} track={rec.primaryTrack} />
          <TrackCard role="2트랙" track={rec.secondaryTrack} />
        </div>
        {alternative && <p>관심 분야에는 <Link to={'/tracks/' + alternative.track.id}>{alternative.track.name}</Link>도 어울려요. {alternative.track.reason}.</p>}
        <div className="actions">
          <Link className="button secondary" to={`/tracks/compare?first=${rec.primaryTrack.id}&second=${rec.secondaryTrack.id}`}>두 트랙 비교</Link>
          <Link className="button" to={NEW_ROADMAP_LINK}>로드맵 만들기</Link>
        </div>
      </> : <p role="status">{unavailableReason}</p>}
    </section>

    <section className="panel">
      <div className="split"><h2>내 흥미 유형</h2>
        <button type="button" className="button secondary" onClick={restart}>다시 하기</button></div>
      <div className="rc-interest">
        {typeScores && <ul className="rc-scores">{sortedScores(result).map(({ code, label, score, top }) =>
          <li key={code} className={top ? 'top' : undefined}><span>{label}</span>
            <span className="credit-bar" aria-hidden="true"><span style={{ width: score * 10 + '%' }} /></span><span>{score}점</span></li>)}</ul>}
        <dl>{topTypes.map(t => <div key={t.code}><dt>{t.label}</dt><dd>{TYPE_HELP[t.code]}</dd></div>)}</dl>
      </div>
      {keywords.length > 0 && <p>관심 분야: {keywords.map(k => k.label).join(', ')}</p>}
      <p className="muted">공식 검사가 아닌 참고용이에요. 정식 검사는 <OfficialTest test={externalTest} />에서 받을 수 있어요.
        {savedAt && ` 이 결과는 지금 브라우저에만 저장돼요(${new Date(savedAt).toLocaleDateString('ko-KR')}).`}</p>
    </section>
  </>;
}

export default function Recommend({ profile, token, onUnauthenticated }) {
  const [meta, setMeta] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, retry] = useState(0);
  const [saved, setSaved] = useState(() => loadSavedResult(profile.id));
  const [form, setForm] = useState({ method: 'QUESTIONNAIRE', answers: {}, selectedTypes: [], keywords: [] });
  const [state, setState] = useState({ status: 'idle' });
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    setLoadError('');
    getHollandQuestions({ token, onUnauthenticated }).then(data => { if (active) setMeta(data); })
      .catch(error => { if (active && error.status !== 401) setLoadError(error.message); });
    return () => { active = false; request.current?.abort(); };
  }, [token, onUnauthenticated, attempt]);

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
    {saved ? <>
      <Result result={saved.result} savedAt={saved.savedAt} restart={restart} />
      <NewRoadmapDialog profile={profile} token={token} onUnauthenticated={onUnauthenticated} />
    </> : <>
      <p><Tip text="직업 흥미를 현실형, 탐구형, 예술형, 사회형, 진취형, 관습형으로 나누는 홀랜드 이론을 따라요.">흥미 유형</Tip>을 알아보고 어울리는 1트랙과 2트랙을 추천해요.</p>
      {loadError && <p role="alert">{loadError}{' '}
        <button type="button" className="button secondary" onClick={() => retry(n => n + 1)}>다시 시도</button></p>}
      {!meta && !loadError && <p role="status">불러오는 중이에요.</p>}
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
        <div className="actions">
          {!body && <span className="muted">{form.method === 'DIRECT' ? '유형 2개를 모두 골라 주세요.' : '모든 문항에 답해 주세요.'}</span>}
          <button className="button" disabled={!body || state.status === 'loading'}>{state.status === 'loading' ? '추천하는 중…' : '추천 받기'}</button>
        </div>
      </form>}
    </>}
  </div>;
}
