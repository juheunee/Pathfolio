import React, { useEffect, useState } from 'react';

// 홈 카드별 조회. 하나가 실패해도 다른 카드는 그대로 표시
export function useHome(load) {
  const [state, setState] = useState({});
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setState({});
    load().then(data => { if (active) setState({ data }); })
      .catch(error => { if (active && error.status !== 401) setState({ error }); });
    return () => { active = false; };
  }, [load, attempt]);
  return { ...state, reload: () => retry(n => n + 1) };
}

// 불러오는 중과 오류 표시가 같은 홈 카드. link: 제목 줄 오른쪽의 더보기
export default function HomeCard({ title, state: { data, error, reload }, link, children }) {
  return <section className="panel home-card">
    <div className="split"><h2>{title}</h2>{link}</div>
    {error ? <p role="alert">{error.message}<br />
      <button type="button" className="button secondary" onClick={reload}>다시 시도</button></p>
      : data ? children(data) : <p role="status" className="muted">불러오는 중이에요.</p>}
  </section>;
}
