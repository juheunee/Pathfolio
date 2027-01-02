import React, { useEffect, useState } from 'react';
import './insights.css';
import { getPopularJobs, hiddenText } from '../insightsApi.js';
import { SAMPLE_NOTE } from '../siteNotice.js';
import Tip from './Tip.jsx';

const Bars = ({ items }) => <ol className="insight-bars">{items.map(item => <li key={item.job.id}>
  <span>{item.job.name}</span>
  <span className="insight-bar" aria-hidden="true"><i style={{ width: item.ratio + '%' }} /></span>
  <b>{item.ratio}%</b><small>{item.count}명</small>
</li>)}</ol>;

// SHARE-04 인기 희망 직무: 트랙(또는 1·2트랙 조합)을 고른 학생·졸업생 대표 로드맵의 희망 직무 상위 3개
// fallbackTracks([{ id, name }])를 주면 조합 자료가 부족할 때 트랙별 인기 직무를 대신 보여 줌
// basis: 어떤 로드맵을 세었는지, note: 집계 기준에 덧붙이는 설명. 둘 다 제목의 말풍선에 표시
export default function PopularJobs({ basis, note = '', trackId, otherTrackId, fallbackTracks, token, onUnauthenticated }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const auth = { token, onUnauthenticated };
    setState({ status: 'loading' });
    getPopularJobs(auth, { trackId, otherTrackId }).then(async data => {
      const fallback = data.isHidden && fallbackTracks?.length
        ? await Promise.all(fallbackTracks.map(async t => ({ track: t, data: await getPopularJobs(auth, { trackId: t.id }) })))
        : null;
      if (active) setState({ status: 'ready', data, fallback });
    }).catch(error => { if (active && error.status !== 401) setState({ status: 'error', message: error.message }); });
    return () => { active = false; };
    // fallbackTracks 는 트랙 ID 가 바뀔 때만 다시 부름
  }, [trackId, otherTrackId, token, onUnauthenticated, attempt, fallbackTracks?.map(t => t.id).join(',')]);

  const { data, fallback } = state;
  return <section className="panel insight" aria-labelledby="popular-jobs-title">
    <h2 id="popular-jobs-title">{data && !data.isHidden
      ? <Tip text={`${basis} 학생과 졸업생의 공개 로드맵 ${data.sampleSize}개를 셌어요. ${note}`.trim()}>많이 고른 희망 직무</Tip>
      : '많이 고른 희망 직무'}</h2>
    {state.status === 'loading' && <p role="status">불러오는 중이에요.</p>}
    {state.status === 'error' && <p role="alert">{state.message}{' '}
      <button type="button" className="button secondary" onClick={() => retry(n => n + 1)}>다시 시도</button></p>}
    {data && !data.isHidden && <Bars items={data.items} />}
    {data?.isHidden && !fallback && <p className="empty">{hiddenText(data.minSample, '공개한 로드맵', '개')}</p>}
    {fallback && <>
      <p>이 조합을 공개한 로드맵이 {data.minSample}개보다 적어서{' '}
        <Tip text="함께 고른 다른 트랙의 직무도 섞여 있을 수 있어요.">트랙별</Tip>로 보여 줘요.</p>
      {fallback.map(({ track, data: d }) => <div key={track.id} className="insight-fallback">
        <h3>{track.name}</h3>
        {d.isHidden ? <p className="empty">{hiddenText(d.minSample, '공개한 로드맵', '개')}</p> : <Bars items={d.items} />}
      </div>)}
    </>}
    {data?.isSample && <p className="sample-notice">{SAMPLE_NOTE}</p>}
  </section>;
}
