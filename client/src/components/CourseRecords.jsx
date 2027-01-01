import React, { useState } from 'react';
import { amount, categories, filterRecords, semesters, statusLabels } from '../academicRecords.js';
import Tip from './Tip.jsx';

const icons = { EARNED: '✓', IN_PROGRESS: '◷', RETAKING: '↻', FAILED: '–' };

export default function CourseRecords({ rows }) {
  const [filters, setFilters] = useState({});
  const [limit, setLimit] = useState(10);
  const visible = filterRecords(rows, filters);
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

  if (!rows.length) return <p className="panel empty">아직 교과 이수 기록이 없습니다. 수강 기록이 등록되면 여기에 표시됩니다.</p>;
  return <section className="panel">
    <div className="ledger-filters">
      <label className="field">과목명 또는 과목 코드
        <input type="search" placeholder="과목 검색" value={filters.query ?? ''} onChange={e => change('query', e.target.value)} />
      </label>
      {select('year', '이수년도', years.map(y => [y, y + '년']))}
      {select('term', '학기', Object.entries(semesters))}
      {select('category', '이수구분', Object.entries(categories))}
      {select('status', '현재 상태', Object.entries(statusLabels))}
      <button className="button secondary" onClick={() => { setFilters({}); setLimit(10); }}>초기화</button>
    </div>
    <div className="split">
      <strong role="status">수강 기록 {visible.length}건 / 전체 {rows.length}건</strong>
      <p className="ledger-hint">성적은 해당 학기 기록이며, 현재 상태는 같은 과목의 모든 이력을 반영합니다.</p>
    </div>
    {!visible.length ? <p className="empty">검색 조건에 맞는 수강 기록이 없습니다.</p> :
      <div className="table-scroll">
        <table aria-label="교과 이수 내역" className="course-ledger">
          <thead><tr><th>이수 학기</th><th>교과목</th><th>이수구분</th><th><Tip text="이수한 과목의 학점이 전공 학점으로 인정되는 트랙이에요.">인정 트랙</Tip></th>
            <th className="number">과목 학점</th><th>성적</th><th>현재 상태</th></tr></thead>
          <tbody>{visible.slice(0, limit).map(row => {
            const { course, current } = row;
            const status = current?.status;
            return <tr key={row.id}>
              <td>{row.takenYear ?? '—'} · {semesters[row.termCode] ?? '학기 미상'}</td>
              <td><strong>{course?.name ?? '과목명 없음'}</strong>
                <small>{course?.code ?? '코드 없음'}</small></td>
              <td data-label="이수구분">{categories[row.recordCategory] ?? '정보 없음'}</td>
              <td data-label="인정 트랙">{row.recognizedTrack?.name ?? '—'}</td>
              <td className="number" data-label="학점">{amount(course?.credits)}</td>
              <td data-label="성적">{row.gradeLetter === null ? '미확정' : row.gradeLetter ?? '—'}</td>
              <td><span className="badge" data-status={status}>
                <span aria-hidden="true">{icons[status]}</span>{statusLabels[status] ?? '확인 필요'}
              </span>
              {current?.retakeCount > 0 && <small>재수강 {current.retakeCount}회 · 취득 {amount(current.earnedCredits, '학점')}</small>}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    {visible.length > limit && <button className="button secondary ledger-more" onClick={() => setLimit(n => n + 10)}>
      이수 내역 더 보기 ({limit} / {visible.length})
    </button>}
    <p className="ledger-hint">재수강 전 성적도 성적 기록에 남습니다. 총 취득 학점에는 과목별로 확정된 학점만 한 번 반영합니다.</p>
  </section>;
}
