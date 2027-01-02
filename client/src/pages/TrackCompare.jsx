import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import { groupByDepartment } from '../trackGroups.js';
import { getTrackComparison, getTracks } from '../api.js';
import { createErrorText, createFromTracks, rememberTracks } from '../newRoadmap.js';
import { CATEGORIES, CATEGORY_LABELS, TRACK_CONDITION, combinationLabel } from '../trackInfo.js';
import PopularJobs from '../components/PopularJobs.jsx';
import Tip from '../components/Tip.jsx';

// S-08 1·2트랙 조합 비교(EXPL-03). 주소의 ?first=&second= 로 고른 트랙을 기억해 새로고침, 공유해도 같은 화면
export default function TrackCompare({ profile, token, onUnauthenticated }) {
  const [params, setParams] = useSearchParams();
  const first = params.get('first') ?? '';
  const second = params.get('second') ?? '';
  const [tracks, setTracks] = useState({ status: 'loading', items: [] });
  const [result, setResult] = useState({ status: 'idle' });
  const [saving, setSaving] = useState({ status: 'idle' });
  const navigate = useNavigate();
  const pending = useRef(false);
  const [attempt, retry] = useState(0);

  useEffect(() => () => { pending.current = false; }, []);

  useEffect(() => {
    let active = true;
    getTracks(token, onUnauthenticated).then(body => {
      if (active) setTracks({ status: 'ready', items: body.items ?? [] });
    }).catch(error => {
      if (active && error.status !== 401) setTracks({ status: 'error', items: [], message: error.message });
    });
    return () => { active = false; };
  }, [token, onUnauthenticated, attempt]);

  useEffect(() => {
    if (!first || !second || first === second) { setResult({ status: 'idle' }); return; }
    let active = true;
    setResult({ status: 'loading' });
    getTrackComparison(token, first, second, onUnauthenticated).then(body => {
      if (!active) return;
      setResult({ status: 'ready', ...body });
      if (body.firstTrackAllowed !== false) rememberTracks(profile.id, first, second);
    }).catch(error => {
      if (active && error.status !== 401) setResult({ status: 'error', message: error.message });
    });
    return () => { active = false; };
  }, [profile.id, token, first, second, onUnauthenticated, attempt]);

  const choose = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
    setSaving({ status: 'idle' });
  };

  async function makeRoadmap() {
    if (pending.current) return;
    pending.current = true;
    setSaving({ status: 'saving' });
    try {
      const id = await createFromTracks({ token, onUnauthenticated }, result.first.track, result.second.track);
      if (!pending.current) return;
      navigate(`/roadmaps/${id}/edit`);
    } catch (error) {
      pending.current = false;
      if (error.status !== 401) setSaving({ status: 'error', message: createErrorText(error) });
    }
  }

  const sides = [result.first, result.second];
  const shared = new Set(result.sharedCourses?.map(c => c.id));
  const options = tracks.items;
  const select = (key, value, label, other) => <label className="field">
    <span>{label}</span>
    <select value={value} disabled={saving.status === 'saving'} onChange={e => choose(key, e.target.value)}>
      <option value="">트랙 선택</option>
      {groupByDepartment(options).map(g => <optgroup key={g.name} label={g.label}>
        {g.items.map(t => <option key={t.id} value={t.id} disabled={t.id === other}>{t.name}</option>)}
      </optgroup>)}
    </select>
  </label>;

  return <>
    <PageTitle title="트랙 조합 비교" />
    {tracks.status === 'error' && <p role="alert">{tracks.message}{' '}
      <button type="button" className="button secondary" onClick={() => retry(n => n + 1)}>다시 시도</button></p>}
    <section className="panel compare-pickers">
      {select('first', first, '1트랙', second)}
      {select('second', second, '2트랙', first)}
    </section>

    {result.status === 'idle' && <p className="empty">비교할 트랙 2개를 골라 주세요.</p>}
    {result.status === 'loading' && <p role="status">불러오는 중이에요.</p>}
    {result.status === 'error' && <p role="alert">{result.message}{' '}
      <button type="button" className="button secondary" onClick={() => retry(n => n + 1)}>다시 시도</button></p>}
    {result.status === 'ready' && <>
      <section className="panel">
        <div className="split">
          <h2>{combinationLabel(result.sameDepartment, result.sameCollege)}</h2>
          <button type="button" className="button" onClick={makeRoadmap} disabled={saving.status === 'saving' || result.firstTrackAllowed === false}>
            {saving.status === 'saving' ? '만드는 중…' : '이 조합으로 로드맵 만들기'}
          </button>
        </div>
        {result.firstTrackAllowed === false && <p className="callout">1트랙은 입학한 단과대학의 트랙에서만 고를 수 있어요. 1트랙을 바꿔 주세요.</p>}
        {saving.status === 'error' && <p role="alert" className="form-error">{saving.message}</p>}
        <div className="table-scroll"><table className="compare-table">
          <thead><tr><th><span className="sr-only">비교 항목</span></th>
            {sides.map(({ track }) => <th key={track.id} scope="col"><Link to={'/tracks/' + track.id}>{track.name}</Link></th>)}</tr></thead>
          <tbody>
            <tr><th scope="row">학부</th>{sides.map(({ track }) => <td key={track.id}>{track.department.collegeName} {track.department.name}</td>)}</tr>
            {sides.some(({ track }) => TRACK_CONDITION[track.code]) && <tr>
              <th scope="row"><Tip text="23학번부터는 이 과목을 B0 이상 받아야 트랙을 고를 수 있어요. '-'는 등록된 조건이 없는 트랙이에요.">선택 조건</Tip></th>
              {sides.map(({ track }) => <td key={track.id}>{TRACK_CONDITION[track.code] ?? '-'}</td>)}
            </tr>}
            <tr>
              <th scope="row"><Tip text="두 트랙에 모두 있는 과목이에요. 학점은 두 트랙 중 한 곳에만 인정돼요.">겹치는 과목</Tip></th>
              <td colSpan={2}>{result.sharedCourses.length ? `${result.sharedCourses.length}과목` : '없음'}</td>
            </tr>
            {CATEGORIES.map(cat => {
              const need = result.trackRequirements.find(r => r.targetKey === cat)?.requiredValue;
              return <tr key={cat}>
                <th scope="row">{CATEGORY_LABELS[cat]}{need != null && <small>졸업 기준 {need}학점</small>}</th>
                {sides.map(({ track, byCategory: { [cat]: group } }) => <td key={track.id}>{group.courses.length ? <>
                  <b>{group.courses.length}과목, {group.credits}학점</b>
                  <CourseNames items={group.courses.filter(c => !shared.has(c.id))} />
                  <CourseNames title="겹치는 과목" items={group.courses.filter(c => shared.has(c.id))} /></> : '등록된 과목 없음'}</td>)}
              </tr>;
            })}
          </tbody>
        </table></div>
      </section>
      <PopularJobs trackId={result.first.track.id} otherTrackId={result.second.track.id} basis="이 조합을 고른"
        fallbackTracks={[result.first.track, result.second.track]} token={token} onUnauthenticated={onUnauthenticated} />
    </>}
  </>;
}

// 두 트랙의 차이가 먼저 보이도록 겹치는 과목은 제목을 붙여 뒤에 따로 표시
const CourseNames = ({ title, items }) => items.length > 0 && <div className={title && 'muted'}>
  {title}<ul>{items.map(c => <li key={c.id}>{c.name}</li>)}</ul></div>;
