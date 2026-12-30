import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { emptyText, getSimilarCourses, plannedText, recognitionText } from '../similarCourses.js';
import { withSampleNote } from '../siteNotice.js';

// 재학생 홈 카드(RECO-02): 이수 과목이 비슷한 학생들이 많이 들은, 아직 안 듣고 대표 로드맵에도 없는 과목. 한 줄 전체 폭
export default function SimilarCourses({ token, onUnauthenticated }) {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    let active = true;
    getSimilarCourses({ token, onUnauthenticated }).then(
      data => { if (active) setState({ data, error: null }); },
      error => { if (active) setState({ data: null, error }); },
    );
    return () => { active = false; };
  }, [token, onUnauthenticated]);
  const { data, error } = state;
  const empty = data && emptyText(data);

  return <section className="panel similar-courses">
    <h2>비슷한 학생들이 들은 과목</h2>
    {error ? <p className="form-error">불러오지 못했어요.</p>
      : !data ? <p role="status">불러오는 중…</p>
      : empty ? <p>{empty}</p> : <>
        <p>나와 이수 과목이 비슷한 학생 <b>{data.peerCount}명</b>이 많이 들었지만, 아직 듣지도 계획하지도 않은 과목이에요. {plannedText(data.plannedExcluded)}</p>
        <ol className="similar-list">
          {data.items.map(item => {
            const recognized = recognitionText(item.recognitions);
            return <li key={item.course.id}>
              <div><b>{item.course.name}</b> <small>{item.course.code} · {item.course.credits}학점</small></div>
              <div className="similar-meter" aria-label={`${data.peerCount}명 중 ${item.count}명 수강`}>
                <span style={{ width: `${Math.round(item.ratio * 100)}%` }} />
              </div>
              <small>{data.peerCount}명 중 {item.count}명 수강{recognized ? ' · ' + recognized : ' · 내 트랙 인정 과목 아님'}</small>
            </li>;
          })}
        </ol>
      </>}
    {data && <small>{withSampleNote(data.notice, data.isSample)}</small>}
    <Link to="/courses">교과목에서 계획에 담기 →</Link>
  </section>;
}
