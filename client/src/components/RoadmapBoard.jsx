import { Link } from 'react-router';
import React from 'react';
import { buildBoard, courseCredits, itemLabel } from '../roadmapBoard.js';
import { TERM_LABELS } from '../trackInfo.js';

function RoadmapItem({ item }) {
  const course = item.kind === 'COURSE';
  const title = typeof item.title === 'string' && item.title.trim()
    ? item.title : item.kind === 'EXTERNAL' && typeof item.customTitle === 'string' && item.customTitle.trim();
  return <li className="plan-item">
    <span className="badge" data-kind={item.kind}>{itemLabel(item.kind)}</span>
    <div className="plan-content">
      <strong>{title || '제목 확인 필요'}</strong>
      {course && <div className="plan-meta">
        {typeof item.courseCode === 'string' && <span>{item.courseCode}</span>}
        {Number.isFinite(item.credits) && item.credits >= 0 && <span>{item.credits}학점</span>}
        {item.isRetake === true && <span>재수강</span>}
      </div>}
      {typeof item.resultNote === 'string' && item.resultNote.trim() && <p>{item.resultNote}</p>}
    </div>
    {item.isCompleted === true && <span className="plan-done">계획 완료</span>}
  </li>;
}

function RoadmapTerm({ year, slot, roadmapId }) {
  const { code, regular, term } = slot;
  const credits = term && !term.incomplete ? courseCredits(term.items) : null;
  const label = TERM_LABELS[code] + (code === 'SUMMER' || code === 'WINTER' ? ' 계절학기' : '');
  return <section className={`panel term${regular ? '' : ' extra-term'}`} aria-label={`${year}학년 ${label}`}>
    <div className="term-heading split">
      <h4>{label}</h4>
      {term && <span>카드 {term.items.length}개 · 교과 계획 <strong>
        {credits === null ? '확인 필요' : `${credits}학점`}
      </strong></span>}
    </div>
    {term?.items.length ? <ul className="plan-items">
      {term.items.map(item => <RoadmapItem key={item.id} item={item} />)}
    </ul> : <p className="empty">{!term ? '학기 정보가 없습니다.' :
      term.incomplete ? '카드 정보를 확인할 수 없습니다.' : '등록된 계획이 없습니다.'}</p>}
    {roadmapId && term && !term.incomplete && <Link className="button secondary" to={`/courses?roadmapId=${roadmapId}&termId=${term.id}`}>교과 카드 추가</Link>}
  </section>;
}

export default function RoadmapBoard({ roadmapId, terms }) {
  const { years, issues } = buildBoard(terms);
  return <section className="roadmap-board">
    <div className="split">
      <h2>학기별 계획</h2>
      <p>계획 학점은 취득 학점에 포함되지 않습니다.</p>
    </div>
    {issues.map(message => <p className="form-error" role="alert" key={message}>{message}</p>)}
    {years.map(({ year, columns }) => <section key={year} className="plan-year">
      <h3>{year}학년</h3>
      <div className="term-grid">
        {columns.map(column => <div className="term-column" key={column[0].code}>
          {column.map(slot => <RoadmapTerm key={slot.term?.id ?? slot.code} year={year} slot={slot} roadmapId={roadmapId} />)}
        </div>)}
      </div>
    </section>)}
  </section>;
}
