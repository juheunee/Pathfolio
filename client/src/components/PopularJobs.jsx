import React, { useEffect, useState } from 'react';
import './insights.css';
import { getPopularJobs, hiddenText } from '../insightsApi.js';

// SHARE-04 인기 희망 직무: 트랙(또는 1·2트랙 조합)을 고른 학생·졸업생 대표 로드맵의 희망 직무 상위 3개
export default function PopularJobs({ title, trackId, otherTrackId, token, onUnauthenticated }) {
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    getPopularJobs({ token, onUnauthenticated }, { trackId, otherTrackId }).then(data => {
      if (active) setState({ status: 'ready', data });
    }).catch(error => { if (active && error.status !== 401) setState({ status: 'error', message: error.message }); });
    return () => { active = false; };
  }, [trackId, otherTrackId, token, onUnauthenticated]);

  const data = state.data;
  return <section className="panel insight" aria-labelledby="popular-jobs-title">
    <h2 id="popular-jobs-title">{title}</h2>
    {state.status === 'loading' && <p role="status">불러오는 중…</p>}
    {state.status === 'error' && <p role="alert" className="form-error">불러오지 못했어요 · {state.message}</p>}
    {data && (data.isHidden ? <p className="empty">{hiddenText(data.sampleSize, data.minSample, '집계 대상 로드맵', '개')}</p>
      : <ol className="insight-bars">{data.items.map(item => <li key={item.job.id}>
        <span>{item.job.name}</span>
        <span className="insight-bar" aria-hidden="true"><i style={{ width: item.ratio + '%' }} /></span>
        <b>{item.ratio}%</b><small>{item.count}명</small>
      </li>)}</ol>)}
    {data && <p className="sample-notice">{data.isHidden ? '' : `로드맵 ${data.sampleSize}개 기준 · `}{data.notice}{data.isSample && ' 시연용 가상 데이터가 포함돼 있어요.'}</p>}
  </section>;
}
