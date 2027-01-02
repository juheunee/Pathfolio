import React, { useState } from 'react';
import { amount, categories, filterRecords, semesters, statusLabels } from '../academicRecords.js';
import Tip from './Tip.jsx';

const icons = { EARNED: '✓', IN_PROGRESS: '◷', RETAKING: '↻', FAILED: '–' };

export default function CourseRecords({ rows }) {
  const [filters, setFilters] = useState({});
  const [limit, setLimit] = useState(10);
  const visible = filterRecords(rows, filters);
  const filtered = Object.values(filters).some(Boolean);
  const years = [...new Set(rows.map(r => r.takenYear).filter(Number.isInteger))];
  const change = (key, value) => {
    setLimit(10);
    setFilters(prev => ({ ...prev, [key]: value }));
  };
  function select(key, label, options) {
    return <label className="field">{label}
      <select value={filters[key] ?? ''} onChange={e => change(key, e.target.value)}>
        <option value="">전체</option>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>;
  }

  if (!rows.length) return <p className="panel empty">아직 수강한 과목이 없어요.</p>;
  return <section className="panel">
    <div className="ledger-filters">
      <label className="field">과목
        <input type="search" placeholder="예: 컴퓨터, CTE0001" value={filters.query ?? ''} onChange={e => change('query', e.target.value)} />
      </label>
      {select('year', '연도', years.map(y => [y, y + '년']))}
      {select('term', '학기', Object.entries(semesters))}
      {select('category', '이수구분', Object.entries(categories))}
      {select('status', '상태', Object.entries(statusLabels))}
      {filtered && <button className="button secondary" onClick={() => { setFilters({}); setLimit(10); }}>초기화</button>}
    </div>
    <strong role="status">{visible.length}건</strong>
    {!visible.length ? <p className="empty">조건에 맞는 과목이 없어요.</p> :
      <div className="table-scroll">
        <table aria-label="교과 이수 내역" className="course-ledger">
          <thead><tr><th>학기</th><th>과목</th><th>이수구분</th><th><Tip text="이수한 과목의 학점이 전공 학점으로 인정되는 트랙이에요.">인정 트랙</Tip></th>
            <th className="number">학점</th><th><Tip text="그 학기에 받은 성적이에요. 재수강해도 예전 성적은 그대로 남아요.">성적</Tip></th>
            <th><Tip text="재수강까지 합친 지금의 결과예요. 같은 과목의 학점은 한 번만 세요.">상태</Tip></th></tr></thead>
          <tbody>{visible.slice(0, limit).map(row => {
            const { course, current } = row;
            const status = current?.status;
            return <tr key={row.id}>
              <td>{row.takenYear ?? '—'}년 {semesters[row.termCode] ?? '학기 미상'}</td>
              <td><strong>{course?.name ?? '과목명 없음'}</strong>
                <small>{course?.code ?? '코드 없음'}</small></td>
              <td data-label="이수구분">{categories[row.recordCategory] ?? '정보 없음'}</td>
              <td data-label="인정 트랙">{row.recognizedTrack?.name ?? '—'}</td>
              <td className="number" data-label="학점">{amount(course?.credits)}</td>
              <td data-label="성적">{row.gradeLetter === null ? '미확정' : row.gradeLetter ?? '—'}</td>
              <td><span className="badge" data-status={status}>
                <span aria-hidden="true">{icons[status]}</span>{statusLabels[status] ?? '확인 필요'}
              </span>
              {current?.retakeCount > 0 && <small>재수강 {current.retakeCount}회</small>}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    {visible.length > limit && <button className="button secondary ledger-more" onClick={() => setLimit(n => n + 10)}>
      더보기
    </button>}
  </section>;
}
