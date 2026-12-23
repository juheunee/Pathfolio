import React, { useEffect, useState } from 'react';
import { courseLabel } from '../graduation.js';
import { loadSimulation, shortfalls } from '../remainingRequirements.js';

export default function RemainingRequirements({ isSample, id, revision, token, onUnauthenticated }) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    loadSimulation(id, { token, onUnauthenticated }, controller.signal,
      value => setResult({ id, revision, retry, ...value }));
    return () => controller.abort();
  }, [id, revision, retry, token, onUnauthenticated]);

  const { data, error } = result.id === id && result.revision === revision && result.retry === retry ? result : {};
  return <section className="panel remaining" aria-label="남은 졸업요건">
    <div className="split">
      <div className="actions" role="status">
        <strong>남은 졸업요건</strong>
        {error ? <>조회 실패 · {error.message}
          <button type="button" className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 조회</button></>
          : !data ? (revision || retry ? '갱신 중…' : '불러오는 중…')
          : !data.basis ? '적용 기준이 없어 판단을 보류합니다'
          : data.eligibleWithPlan ? <span className="badge">계획 포함 · 조회 요건 충족</span>
          : <span className="badge amber">계획 포함 · 추가 이수 필요</span>}
      </div>
      <small>{(isSample || data?.basis?.isSample) && '시연 데이터 · '}학교 공식 판정 아님</small>
    </div>
    {data?.basis && !data.eligibleWithPlan && <Shortfalls data={data} />}
  </section>;
}

function Shortfalls({ data }) {
  const { main, details } = shortfalls(data);
  const courses = data.missingCourses.filter(course => course?.name);
  return <>
    {main.length > 0 && <div>{main.join(' · ')}</div>}
    {(details.length > 0 || courses.length > 0) && <details>
      <summary>세부 부족 요건{courses.length > 0 && ' 및 전공필수 후보'}</summary>
      {details.join(' · ')}
      {courses.length > 0 && <div>전공필수 후보 (모두 이수할 필요는 없음)
        <ul>{courses.map(course => <li key={course.trackId + ':' + course.courseId}>
          {course.trackName} {course.name} {courseLabel(course)}
        </li>)}</ul>
      </div>}
    </details>}
  </>;
}
