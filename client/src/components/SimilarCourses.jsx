import React, { useCallback } from 'react';
import { Link } from 'react-router';
import { basisText, emptyText, getSimilarCourses, gradeText, recognitionText } from '../similarCourses.js';
import { SAMPLE_NOTE } from '../siteNotice.js';
import HomeCard, { useHome } from './HomeCard.jsx';
import Tip from './Tip.jsx';

// 재학생 홈 카드(RECO-02): 이수 과목이 비슷한 학생들이 많이 들은, 아직 안 듣고 대표 로드맵에도 없는 과목
// roadmapId: 과목을 누르면 교과목 화면에서 담을 대상으로 미리 고를 대표 로드맵
export default function SimilarCourses({ roadmapId, token, onUnauthenticated }) {
  const state = useHome(useCallback(() => getSimilarCourses({ token, onUnauthenticated }), [token, onUnauthenticated]));
  const title = '비슷한 학생들이 들은 과목';

  return <HomeCard state={state} title={state.data?.items.length ? <Tip text={basisText(state.data)}>{title}</Tip> : title}>
    {data => emptyText(data) ? <p>{emptyText(data)}</p> : <>
      <div className="table-scroll"><table className="similar-table">
        <thead><tr><th>과목</th><th>학점</th><th><Tip text="괄호가 있으면 그 트랙에서만 그렇게 인정돼요.">이수 구분</Tip></th><th>권장 학년</th><th>들은 학생</th></tr></thead>
        <tbody>{data.items.map(({ course, count, ratio, recognitions }) => <tr key={course.id}>
          <td><Link to={'/courses?' + new URLSearchParams({ ...(roadmapId && { roadmapId }), query: course.code })}>{course.name}</Link></td>
          <td>{course.credits}</td>
          <td>{recognitionText(recognitions) || '내 트랙 과목 아님'}</td>
          <td>{gradeText(recognitions) || '-'}</td>
          <td><div className="similar-count">
            <span className="credit-bar" aria-hidden="true"><span style={{ width: Math.round(ratio * 100) + '%' }} /></span>
            {data.peerCount}명 중 {count}명
          </div></td>
        </tr>)}</tbody>
      </table></div>
      {data.isSample && <small>{SAMPLE_NOTE}</small>}
    </>}
  </HomeCard>;
}
