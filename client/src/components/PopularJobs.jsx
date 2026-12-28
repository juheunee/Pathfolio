import React, { useEffect, useState } from 'react';
import './insights.css';
import { getPopularJobs, hiddenText } from '../insightsApi.js';

const Bars = ({ items }) => <ol className="insight-bars">{items.map(item => <li key={item.job.id}>
  <span>{item.job.name}</span>
  <span className="insight-bar" aria-hidden="true"><i style={{ width: item.ratio + '%' }} /></span>
  <b>{item.ratio}%</b><small>{item.count}명</small>
</li>)}</ol>;

// SHARE-04 인기 희망 직무: 트랙(또는 1·2트랙 조합)을 고른 학생·졸업생 대표 로드맵의 희망 직무 상위 3개
// fallbackTracks([{ id, name }])를 주면 조합 자료가 부족할 때 트랙별 인기 직무를 대신 보여 줌
export default function PopularJobs({ title, trackId, otherTrackId, fallbackTracks, token, onUnauthenticated }) {
  const [state, setState] = useState({ status: 'loading' });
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
  }, [trackId, otherTrackId, token, onUnauthenticated, fallbackTracks?.map(t => t.id).join(',')]);

  const { data, fallback } = state;
  return <section className="panel insight" aria-labelledby="popular-jobs-title">
    <h2 id="popular-jobs-title">{title}</h2>
    {state.status === 'loading' && <p role="status">불러오는 중…</p>}
    {state.status === 'error' && <p role="alert" className="form-error">불러오지 못했어요 · {state.message}</p>}
    {data && !data.isHidden && <Bars items={data.items} />}
    {data?.isHidden && !fallback && <p className="empty">{hiddenText(data.minSample, '공개한 로드맵', '개')}</p>}
    {fallback && <>
      <p className="empty">이 조합을 공개한 로드맵이 {data.minSample}개보다 적어, 트랙별로 많이 고른 희망 직무를 대신 보여 줘요.</p>
      {fallback.map(({ track, data: d }) => <div key={track.id} className="insight-fallback">
        <h3>{track.name}</h3>
        {d.isHidden ? <p className="empty">{hiddenText(d.minSample, '공개한 로드맵', '개')}</p> : <Bars items={d.items} />}
      </div>)}
    </>}
    {data && <p className="sample-notice">{data.isHidden ? '' : `로드맵 ${data.sampleSize}개 기준 · `}{data.notice}{data.isSample && ' 시연용 가상 데이터가 포함돼 있어요.'}</p>}
  </section>;
}
