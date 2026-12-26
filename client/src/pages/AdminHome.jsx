import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { analyticsFileName, analyticsFilters, getAnalytics, getAnalyticsFile, gradeLevels, percent } from '../adminAnalytics.js';
import { getDepartments } from '../api.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import PageTitle from '../components/PageTitle.jsx';
import './adminHome.css';

// S-18 관리자 홈: 학부, 학년 조건에 맞는 로드맵 집계
export default function AdminHome({ token, onUnauthenticated }) {
  const [params, setParams] = useSearchParams();
  const filters = analyticsFilters(params);
  const query = filters.toString();

  function change(name, value) {
    const next = new URLSearchParams(filters);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  }

  return <>
    <PageTitle title="관리자 홈" />
    <p>학생과 졸업생이 만든 로드맵의 집계입니다. 이름, 이메일, 성적은 포함하지 않습니다.</p>
    <Filters {...{ filters, change, token, onUnauthenticated }} reset={() => setParams({})} />
    <Analytics key={query} {...{ query, token, onUnauthenticated }} />
  </>;
}

function Filters({ filters, change, reset, token, onUnauthenticated }) {
  const [departments, setDepartments] = useState([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const departmentId = filters.get('departmentId') ?? '';

  useEffect(() => {
    let active = true;
    getDepartments(token, onUnauthenticated).then(data => {
      if (!Array.isArray(data?.items)) throw new Error();
      if (active) setDepartments(data.items);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [token, onUnauthenticated, attempt]);

  return <section className="panel" aria-label="집계 조건">
    <div className="analytics-filters">
      <label className="field">학부
        <select value={departmentId} onChange={e => change('departmentId', e.target.value)}>
          <option value="">전체</option>
          {departmentId && !departments.some(d => d.id === departmentId) && <option value={departmentId}>학부 ID {departmentId}</option>}
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      <label className="field">학년
        <select value={filters.get('gradeLevel') ?? ''} onChange={e => change('gradeLevel', e.target.value)}>
          <option value="">전체</option>
          {Object.entries(gradeLevels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button type="button" className="button secondary" onClick={reset}>조건 초기화</button>
    </div>
    {failed && <p role="alert">학부 목록을 불러오지 못했습니다. <button type="button" className="button secondary"
      onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>다시 시도</button></p>}
  </section>;
}

function Analytics({ query, token, onUnauthenticated }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getAnalytics(query, { token, onUnauthenticated, signal }).then(result => {
      if (!signal.aborted) setData(result);
    }).catch(e => {
      if (!signal.aborted && e.status !== 401) setError(e.message);
    });
    return () => controller.abort();
  }, [query, token, onUnauthenticated, attempt]);

  if (error) return <section className="panel"><p role="alert">{error}</p>
    <button type="button" className="button secondary" onClick={() => { setError(''); setAttempt(n => n + 1); }}>다시 시도</button></section>;
  if (!data) return <p role="status">집계를 불러오는 중입니다.</p>;
  if (data.isHidden) return <section className="panel">
    <h2>집계 대상이 {data.minAccounts}명 미만이라 표시하지 않습니다.</h2>
    <p>학부나 학년 조건을 넓혀 주세요.</p>
  </section>;

  const { accountCount, ownerCount, roadmapCount, representativeCount, tracks, combinations, visibility } = data;
  const maxTrack = Math.max(...tracks.map(t => t.primaryCount + t.secondaryCount));
  const maxVisibility = Math.max(...Object.values(visibility));
  const samePercent = percent(combinations.sameDepartment, roadmapCount);
  const combos = [
    ['같은 학부 조합', combinations.sameDepartment, samePercent],
    ['다른 학부 조합', combinations.differentDepartment, roadmapCount ? 100 - samePercent : 0],
  ];

  return <>
    <ExportButtons {...{ query, token, onUnauthenticated }} />
    <div className="metrics">
      <section className="panel"><h2>로드맵을 만든 계정</h2><p>{ownerCount}명</p>
        <small>대상 {accountCount}명 중 {percent(ownerCount, accountCount)}%</small></section>
      <section className="panel"><h2>전체 로드맵</h2><p>{roadmapCount}개</p><small>한 사람이 여러 개를 만들 수 있음</small></section>
      <section className="panel"><h2>대표 로드맵</h2><p>{representativeCount}개</p><small>한 사람당 최대 1개</small></section>
    </div>
    <div className="analytics-grid">
      <section className="panel">
        <div className="split"><h2>트랙별 로드맵 수</h2>
          <span className="analytics-legend" aria-hidden="true"><span className="first">1트랙</span><span className="second">2트랙</span></span></div>
        <div className="table-scroll"><table className="analytics-table">
          <thead><tr><th>트랙</th><th className="count">1트랙</th><th className="count">2트랙</th><th className="count">합계</th><th className="chart" aria-hidden="true" /></tr></thead>
          <tbody>{tracks.map(t => <tr key={t.id}>
            <th scope="row">{t.name}<small>{t.departmentName}</small></th>
            <td className="count">{t.primaryCount}</td>
            <td className="count">{t.secondaryCount}</td>
            <td className="count"><b>{t.primaryCount + t.secondaryCount}</b></td>
            <td aria-hidden="true"><Bar parts={[percent(t.primaryCount, maxTrack), percent(t.secondaryCount, maxTrack)]} /></td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <div className="analytics-side">
        <section className="panel"><h2>트랙 조합</h2>
          <Bar parts={combos.map(([, , share]) => share)} />
          <dl className="analytics-legend">{combos.map(([label, count, share], i) => <div key={label}>
            <dt className={i ? 'second' : 'first'}>{label}</dt><dd><b>{count}개</b> {share}%</dd>
          </div>)}</dl>
        </section>
        <section className="panel"><h2>공개 범위</h2>
          <table className="analytics-table"><tbody>{Object.entries(visibilityLabels).map(([key, label]) => <tr key={key}>
            <th scope="row">{label}</th>
            <td className="chart" aria-hidden="true"><Bar parts={[percent(visibility[key], maxVisibility)]} /></td>
            <td className="count">{visibility[key]}개</td>
          </tr>)}</tbody></table>
        </section>
      </div>
    </div>
    {data.isSample && <p className="sample-notice">시연용 가상 데이터가 포함된 집계입니다.</p>}
  </>;
}

function ExportButtons({ query, token, onUnauthenticated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download(format) {
    setBusy(true);
    setError('');
    try {
      const url = URL.createObjectURL(await getAnalyticsFile(query, format, { token, onUnauthenticated }));
      const link = document.createElement('a');
      link.href = url;
      link.download = analyticsFileName(format);
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="analytics-export">
    <div className="actions">
      {[['csv', 'CSV'], ['xlsx', 'Excel']].map(([format, label]) => <button key={format} type="button" className="button secondary"
        aria-label={label + ' 내려받기'} title={label + ' 내려받기'} disabled={busy} onClick={() => download(format)}>
        {label}
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2v8M4.8 7 8 10.2 11.2 7M2.5 10.5v2a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-2" />
        </svg>
      </button>)}
    </div>
    {busy && <p role="status">파일을 만드는 중입니다.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </div>;
}

// 막대 길이만 표시(숫자는 옆 칸의 글자로 제공)
const Bar = ({ parts }) => <div className="analytics-bar" aria-hidden="true">
  {parts.map((width, i) => width > 0 && <span key={i} className={i ? 'second' : 'first'} style={{ width: width + '%' }} />)}
</div>;
