import React from 'react';
import { amount, semesters } from '../academicRecords.js';

export default function ActivityRecords({ items, points }) {
  const { raw, recognized, required, byCategory, terms, guide } = points;
  return <>
    <section className="panel">
      <h2>비교과 포인트</h2>
      <dl className="ledger-summary">
        <div><dt>전체 획득</dt><dd>{amount(raw, ' pt')}</dd></div>
        <div><dt>인정 포인트</dt><dd>{amount(recognized, ' pt')}</dd></div>
        <div><dt>필요 포인트</dt><dd>{required == null ? '기준 미확인' : amount(required, ' pt')}</dd></div>
      </dl>
      <p className="callout">학기별 인정 상한과 다음 학기 이월이 적용되어 획득한 학기와 인정되는 학기, 총 포인트가 다를 수 있습니다.</p>
      {guide && <p>남은 필요 포인트 <strong>{amount(guide.remainingPoints, ' pt')}</strong> · 남은 {amount(guide.remainingTerms)}학기 동안
        추가 인정 가능 상한 {amount(guide.maxAchievable, ' pt')}
        {guide.achievable === false && ' · 남은 학기 내 충족이 어려워 확인이 필요합니다.'}</p>}
    </section>
    {!items.length && <p className="panel empty">아직 등록된 비교과 활동이 없습니다.</p>}
    {!!(terms.length || Object.keys(byCategory).length) && <div className="dashboard-grid">
      <section className="panel"><h2>영역별 획득 포인트</h2>
        <dl className="point-list">{Object.entries(byCategory).map(([name, value]) =>
          <div key={name}><dt>{name}</dt><dd>{amount(value, ' pt')}</dd></div>)}</dl>
      </section>
      <section className="panel"><h2>학기별 인정 결과</h2>
        <div className="table-scroll"><table aria-label="학기별 인정 결과">
          <thead><tr><th>학기차</th><th className="number">획득</th><th className="number">인정</th></tr></thead>
          <tbody>{terms.map(t => <tr key={t.ordinal}>
            <td>{t.ordinal}학기차</td><td className="number">{amount(t.raw, ' pt')}</td>
            <td className="number">{amount(t.recognized, ' pt')}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </div>}
    {!!items.length && <section className="panel">
      <h2>비교과 활동 {items.length}건</h2>
      <div className="table-scroll"><table aria-label="비교과 활동 원장">
        <thead><tr><th>활동 학기</th><th>활동명</th><th>영역</th><th className="number">획득</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.id}>
          <td>{item.earnedYear ?? '—'} · {semesters[item.termCode] ?? '학기 미상'}</td>
          <td>{item.programName ?? '활동명 미제공'}{item.isSample && <small>sample</small>}</td>
          <td>{item.categoryName ?? '정보 없음'}</td><td className="number">{amount(item.earnedPoints, ' pt')}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}
  </>;
}
