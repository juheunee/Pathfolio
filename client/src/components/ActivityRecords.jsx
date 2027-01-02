import React from 'react';
import { amount, semesters } from '../academicRecords.js';
import { pointAdvice } from '../graduation.js';
import Tip from './Tip.jsx';

export default function ActivityRecords({ items, points }) {
  const { raw, recognized, required, byCategory, terms, guide } = points;
  return <>
    <section className="panel">
      <h2>비교과 포인트</h2>
      <dl className="ledger-summary">
        <div><dt>획득</dt><dd>{amount(raw)}</dd></div>
        <div><dt><Tip text="한 학기에 인정되는 포인트는 정해져 있고, 넘은 포인트는 다음 학기로 넘어가요.">인정</Tip></dt><dd>{amount(recognized)}</dd></div>
        <div><dt>졸업 기준</dt><dd>{required == null ? '확인 필요' : amount(required)}</dd></div>
      </dl>
      {guide?.remainingPoints > 0 && <p>{pointAdvice(guide)}</p>}
    </section>
    {!items.length && <p className="panel empty">아직 참여한 비교과 활동이 없어요.</p>}
    {!!(terms.length || Object.keys(byCategory).length) && <div className="dashboard-grid">
      <section className="panel"><h2>영역별 획득</h2>
        <dl className="point-list">{Object.entries(byCategory).map(([name, value]) =>
          <div key={name}><dt>{name}</dt><dd>{amount(value)}</dd></div>)}</dl>
      </section>
      <section className="panel"><h2>학기별 인정</h2>
        <div className="table-scroll"><table aria-label="학기별 인정 포인트">
          <thead><tr><th>학기</th><th className="number">획득</th><th className="number">인정</th></tr></thead>
          <tbody>{terms.map(t => <tr key={t.ordinal}>
            <td>{t.ordinal}번째 학기</td><td className="number">{amount(t.raw)}</td>
            <td className="number">{amount(t.recognized)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </div>}
    {!!items.length && <section className="panel">
      <h2>활동 {items.length}건</h2>
      <div className="table-scroll"><table aria-label="비교과 활동 내역">
        <thead><tr><th>학기</th><th>활동</th><th>영역</th><th className="number">포인트</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.id}>
          <td>{item.earnedYear ?? '—'}년 {semesters[item.termCode] ?? '학기 미상'}</td>
          <td>{item.programName ?? '활동명 미제공'}</td>
          <td>{item.categoryName ?? '정보 없음'}</td><td className="number">{amount(item.earnedPoints)}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}
  </>;
}
