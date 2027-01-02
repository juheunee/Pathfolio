import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { analyticsFileName, analyticsFilters, getAnalytics, getAnalyticsFile, getUsage, getUsageFile, gradeLevels, percent, usageFilters, usagePeriods } from '../adminAnalytics.js';
import { getDepartments } from '../api.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import { useHome } from '../components/HomeCard.jsx';
import PageTitle from '../components/PageTitle.jsx';
import Tip from '../components/Tip.jsx';
import './adminHome.css';

// S-18 관리자 홈: 로드맵 집계와 화면 이용 현황
export default function AdminHome(auth) {
  const [params, setParams] = useSearchParams();
  const usage = params.get('tab') === 'usage';
  return <>
    <PageTitle title="관리자 홈" />
    <div className="view-controls" role="group" aria-label="집계 종류">
      <button type="button" aria-pressed={!usage} onClick={() => setParams({})}>로드맵 집계</button>
      <button type="button" aria-pressed={usage} onClick={() => setParams({ tab: 'usage' })}>이용 현황</button>
    </div>
    {usage ? <Usage {...auth} /> : <Roadmaps {...auth} />}
  </>;
}

// 학부, 학년 조건에 맞는 로드맵 집계
function Roadmaps({ token, onUnauthenticated }) {
  const [params, setParams] = useSearchParams();
  const filters = analyticsFilters(params);
  const query = filters.toString();

  function change(name, value) {
    const next = new URLSearchParams(filters);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  }

  return <Analytics {...{ query, token, onUnauthenticated }}>
    <Filters {...{ filters, change, token, onUnauthenticated }} reset={() => setParams({})} />
  </Analytics>;
}

// 학년 선택. 두 집계에서 함께 사용
const GradeFilter = ({ value, change }) => <label className="field">학년
  <select value={value ?? ''} onChange={e => change('gradeLevel', e.target.value)}>
    <option value="">전체</option>
    {Object.entries(gradeLevels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select>
</label>;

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

  return <>
    <div className="analytics-filters" role="group" aria-label="집계 조건">
      <label className="field">학부
        <select value={departmentId} onChange={e => change('departmentId', e.target.value)}>
          <option value="">전체</option>
          {departmentId && !departments.some(d => d.id === departmentId) && <option value={departmentId}>학부 ID {departmentId}</option>}
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      <GradeFilter value={filters.get('gradeLevel')} change={change} />
      {filters.size > 0 && <button type="button" className="button secondary" onClick={reset}>조건 초기화</button>}
    </div>
    {failed && <p role="alert">학부 목록을 불러오지 못했습니다. <button type="button" className="button secondary"
      onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>다시 시도</button></p>}
  </>;
}

// 조건(children)과 내려받기 버튼을 한 줄에 두고 아래에 집계 표시
function Analytics({ query, token, onUnauthenticated, children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setData(null);
    setError('');
    getAnalytics(query, { token, onUnauthenticated, signal }).then(result => {
      if (!signal.aborted) setData(result);
    }).catch(e => {
      if (!signal.aborted && e.status !== 401) setError(e.message);
    });
    return () => controller.abort();
  }, [query, token, onUnauthenticated, attempt]);

  return <>
    <section className="panel analytics-toolbar">
      {children}
      {!error && !data?.isHidden && <ExportButtons key={query} {...{ query, token, onUnauthenticated }} disabled={!data}
        getFile={getAnalyticsFile} fileName={analyticsFileName} />}
    </section>
    {error ? <section className="panel"><p role="alert">{error}</p>
      <button type="button" className="button secondary" onClick={() => setAttempt(n => n + 1)}>다시 시도</button></section>
      : <Summary data={data} />}
  </>;
}

const Hidden = ({ data }) => <section className="panel">
  <h2>집계 대상이 {data.minAccounts}명 미만이라 표시하지 않습니다.</h2>
  <p>조건을 넓혀 주세요.</p>
</section>;

function Summary({ data }) {
  if (!data) return <p role="status">집계를 불러오는 중입니다.</p>;
  if (data.isHidden) return <Hidden data={data} />;

  const { accountCount, ownerCount, roadmapCount, representativeCount, tracks, combinations, visibility } = data;
  const maxTrack = Math.max(...tracks.map(t => t.primaryCount + t.secondaryCount));
  const maxVisibility = Math.max(...Object.values(visibility));
  const samePercent = percent(combinations.sameDepartment, roadmapCount);
  const combos = [
    ['같은 학부 조합', combinations.sameDepartment, samePercent],
    ['다른 학부 조합', combinations.differentDepartment, roadmapCount ? 100 - samePercent : 0],
  ];

  return <>
    <div className="metrics analytics-metrics">
      <section className="panel"><h2>로드맵을 만든 사람</h2><p>{ownerCount}명{' '}
        <small>{accountCount}명 중 {percent(ownerCount, accountCount)}%</small></p></section>
      <section className="panel"><h2>전체 로드맵</h2><p>{roadmapCount}개</p></section>
      <section className="panel"><h2><Tip text="학생이 홈 화면에 보이도록 고른 로드맵입니다. 한 사람이 하나만 고를 수 있습니다.">대표 로드맵</Tip></h2><p>{representativeCount}개</p></section>
    </div>
    <div className="analytics-grid">
      <section className="panel">
        <h2>트랙별 로드맵 수</h2>
        <div className="table-scroll"><table className="analytics-table">
          <thead><tr><th>트랙</th><th className="count first">1트랙</th><th className="count second">2트랙</th><th className="count">합계</th><th className="chart" aria-hidden="true" /></tr></thead>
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
        <section className="panel"><h2><Tip text="익명 공개는 작성자의 이름과 이메일을 숨기고, 친구 공개는 수락한 친구에게만 보입니다.">공개 범위</Tip></h2>
          <table className="analytics-table"><tbody>{Object.entries(visibilityLabels).map(([key, label]) => <tr key={key}>
            <th scope="row">{label}</th>
            <td className="chart" aria-hidden="true"><Bar parts={[percent(visibility[key], maxVisibility)]} /></td>
            <td className="count">{visibility[key]}개</td>
          </tr>)}</tbody></table>
        </section>
      </div>
    </div>
    {data.isSample && <p className="sample-notice">가상 데이터 포함</p>}
  </>;
}

const usageFileName = format => analyticsFileName(format, undefined, '이용현황');

// 학생이 화면을 연 횟수: 날짜별, 화면별, 시간대별
function Usage({ token, onUnauthenticated }) {
  const [params, setParams] = useSearchParams();
  const filters = usageFilters(params);
  const query = filters.toString();
  const { data, error, reload } = useHome(useCallback(() => getUsage(query, { token, onUnauthenticated }), [query, token, onUnauthenticated]));

  function change(name, value) {
    const next = new URLSearchParams(filters);
    if (value) next.set(name, value);
    else next.delete(name);
    next.set('tab', 'usage');
    setParams(next);
  }

  return <>
    <section className="panel analytics-toolbar">
      <div className="analytics-filters" role="group" aria-label="집계 조건">
        <label className="field">기간
          <select value={filters.get('days')} onChange={e => change('days', e.target.value)}>
            {Object.entries(usagePeriods).map(([days, label]) => <option key={days} value={days}>{label}</option>)}
          </select>
        </label>
        <GradeFilter value={filters.get('gradeLevel')} change={change} />
      </div>
      {!error && !data?.isHidden && <ExportButtons key={query} {...{ query, token, onUnauthenticated }} disabled={!data?.totalCount}
        getFile={getUsageFile} fileName={usageFileName} />}
    </section>
    {error ? <section className="panel"><p role="alert">{error.message}</p>
      <button type="button" className="button secondary" onClick={reload}>다시 시도</button></section>
      : !data ? <p role="status">이용 현황을 불러오는 중입니다.</p>
      : data.isHidden ? <Hidden data={data} />
      : !data.totalCount ? <section className="panel"><p>이 기간의 이용 기록이 없습니다.</p></section>
      : <UsageSummary data={data} />}
  </>;
}

const monthDay = date => date.slice(5).split('-').map(Number).join('.');

function UsageSummary({ data: { totalCount, daily, hourly, screens } }) {
  const maxScreen = screens[0].count;
  // 오늘부터 거꾸로 세어 이름표를 최대 7개만 표시
  const step = Math.ceil(daily.length / 7);
  return <>
    <section className="panel">
      <div className="split">
        <h2><Tip text="학생과 졸업생이 화면을 연 횟수입니다. 누가 열었는지는 저장하지 않아 사람 수와 다릅니다.">날짜별 이용 횟수</Tip></h2>
        <p>전체 <b>{totalCount.toLocaleString()}회</b></p>
      </div>
      <Columns items={daily.map(({ date, count }, i) => ({
        key: date, label: monthDay(date), count, tick: (daily.length - 1 - i) % step === 0,
      }))} />
    </section>
    <div className="analytics-grid">
      <section className="panel"><h2>화면별 이용 횟수</h2>
        <table className="analytics-table usage-screens"><tbody>{screens.map(({ id, name, count }) => <tr key={id}>
          <th scope="row">{name}</th>
          <td className="chart" aria-hidden="true"><Bar parts={[count && Math.max(1, percent(count, maxScreen))]} /></td>
          <td className="count">{count.toLocaleString()}회</td>
        </tr>)}</tbody></table>
      </section>
      <section className="panel"><h2>시간대별 이용 횟수</h2>
        <Columns items={hourly.map(({ hour, count }) => ({ key: hour, label: hour + '시', count, tick: hour % 6 === 0 }))} />
      </section>
    </div>
  </>;
}

// 세로 막대. 가장 많은 막대에만 횟수를 적고 나머지는 마우스를 올리면 표시
function Columns({ items }) {
  const max = Math.max(...items.map(item => item.count));
  const peak = items.findIndex(item => item.count === max);
  return <ol className="usage-columns">{items.map(({ key, label, count, tick }, i) => <li key={key} className={i === peak ? 'peak' : undefined}>
    <span className="usage-value" style={{ bottom: percent(count, max) + '%' }}><span className="usage-label">{label} </span><b>{count.toLocaleString()}회</b></span>
    {count > 0 && <span className="usage-bar" style={{ height: percent(count, max) + '%' }} />}
    {tick && <span className="usage-tick" aria-hidden="true">{label}</span>}
  </li>)}</ol>;
}

function ExportButtons({ query, token, onUnauthenticated, disabled, getFile, fileName }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download(format) {
    setBusy(true);
    setError('');
    try {
      const url = URL.createObjectURL(await getFile(query, format, { token, onUnauthenticated }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName(format);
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
      {[['csv', 'CSV'], ['xlsx', 'Excel']].map(([format, label]) => <Tip key={format} text="고른 조건의 집계를 내려받습니다."><button type="button" className="button secondary"
        aria-label={label + ' 내려받기'} disabled={disabled || busy} onClick={() => download(format)}>
        {label}
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2v8M4.8 7 8 10.2 11.2 7M2.5 10.5v2a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-2" />
        </svg>
      </button></Tip>)}
    </div>
    {busy && <p role="status">파일을 만드는 중입니다.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </div>;
}

// 막대 길이만 표시(숫자는 옆 칸의 글자로 제공)
const Bar = ({ parts }) => <div className="analytics-bar" aria-hidden="true">
  {parts.map((width, i) => width > 0 && <span key={i} className={i ? 'second' : 'first'} style={{ width: width + '%' }} />)}
</div>;
