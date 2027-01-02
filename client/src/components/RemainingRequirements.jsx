import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { courseLabel } from '../graduation.js';
import { graduationSummary } from '../homeSummary.js';
import { loadSimulation, shortfalls, unchosenTrackItems } from '../remainingRequirements.js';
import { UNCHOSEN_TRACK_HELP } from '../terms.js';
import Tip from './Tip.jsx';

// 로드맵 편집 화면의 졸업 요건 요약. 판정 이름은 내 로드맵 목록과 같은 값 사용
export default function RemainingRequirements({ id, revision, token, onUnauthenticated, onUnchosen }) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    loadSimulation(id, { token, onUnauthenticated }, controller.signal,
      value => {
        setResult({ id, revision, retry, ...value });
        onUnchosen(unchosenTrackItems(value.data));
      });
    return () => controller.abort();
  }, [id, revision, retry, token, onUnauthenticated, onUnchosen]);

  const { data, error } = result.id === id && result.revision === revision && result.retry === retry ? result : {};
  const unchosen = unchosenTrackItems(data).length;
  const verdict = graduationSummary(data)?.verdict;
  return <section className="panel remaining" aria-label="졸업 요건">
    <div className="split">
      <div className="actions" role="status">
        <strong>졸업 요건</strong>
        {error ? <>{error.message}
          <button type="button" className="button secondary" onClick={() => setRetry(n => n + 1)}>다시 시도</button></>
          : !data ? '계산하는 중…' : <span className="badge" data-verdict={verdict}>{verdict}</span>}
        {unchosen > 0 && <Tip text={UNCHOSEN_TRACK_HELP}>
          인정 트랙을 고르지 않은 과목 {unchosen}개</Tip>}
      </div>
      <Link className="button secondary" to={`/graduation?roadmapId=${id}`}>자세히 보기</Link>
    </div>
    {data?.basis && !data.eligibleWithPlan && <Shortfalls data={data} />}
  </section>;
}

function Shortfalls({ data }) {
  const { main, details } = shortfalls(data);
  const courses = data.missingCourses.filter(course => course?.name);
  return <>
    {main.length > 0 && <div>{main.join(', ')}</div>}
    {(details.length > 0 || courses.length > 0) && <details>
      <summary>부족한 항목 더보기</summary>
      {details.join(', ')}
      {courses.length > 0 && <div>아직 듣지 않은 전공필수 (모두 들을 필요는 없어요)
        <ul>{courses.map(course => <li key={course.trackId + ':' + course.courseId}>
          {course.trackName} {course.name} {courseLabel(course)}
        </li>)}</ul>
      </div>}
    </details>}
  </>;
}
