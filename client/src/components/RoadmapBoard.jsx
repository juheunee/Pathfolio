import CourseStatus, { useCourseHistory } from './CourseStatus.jsx';
import { statusLabels } from '../academicRecords.js';
import { canRemoveTerm, termOptions } from '../roadmapPlans.js';
import { Link } from 'react-router';
import React, { useRef, useState } from 'react';
import RoadmapItemDialog from './RoadmapItemDialog.jsx';
import { buildBoard, courseCredits, itemLabel } from '../roadmapBoard.js';
import { TERM_LABELS } from '../trackInfo.js';

const OfficialRecords = React.createContext(null);

function RoadmapItem({ item, open, action }) {
  const course = item.kind === 'COURSE';
  const official = React.useContext(OfficialRecords)?.get(item.courseId);
  const title = typeof item.title === 'string' && item.title.trim()
    ? item.title : item.kind === 'EXTERNAL' && typeof item.customTitle === 'string' && item.customTitle.trim();
  return <li className="plan-item">
    <span className="badge" data-kind={item.kind}>{itemLabel(item.kind)}</span>
    <div className="plan-content">
      {open ? <button type="button" className="item-trigger" data-card={item.id} aria-haspopup="dialog"
        onClick={() => open({ item, title: title || '제목 확인 필요' })}>
        <strong>{title || '제목 확인 필요'}</strong> <span>{action}</span>
      </button> : <strong>{title || '제목 확인 필요'}</strong>}
      {course && <div className="plan-meta">
        {typeof item.courseCode === 'string' && <span>{item.courseCode}</span>}
        {Number.isFinite(item.credits) && item.credits >= 0 && <span>{item.credits}학점</span>}
        {item.isRetake === true && <span>재수강 계획</span>}
        {official && <CourseStatus status={{
          label: '공식 ' + statusLabels[official.status], locked: official.status !== 'FAILED' && !item.isRetake,
        }} />}
      </div>}
      {typeof item.resultNote === 'string' && item.resultNote.trim() && <p>{item.resultNote}</p>}
    </div>
    {item.isCompleted === true && <span className="plan-done">계획 완료</span>}
  </li>;
}

function RoadmapTerm({ year, slot, roadmapId, open, openPlan }) {
  const { code, regular, term } = slot;
  const credits = term && !term.incomplete ? courseCredits(term.items) : null;
  const label = TERM_LABELS[code] + (code === 'SUMMER' || code === 'WINTER' ? ' 계절학기' : '');
  return <section id={roadmapId && term ? 'term-' + term.id : undefined} tabIndex={roadmapId ? -1 : undefined}
    className={`panel term${regular ? '' : ' extra-term'}`} aria-label={`${year}학년 ${label}`}>
    <div className="term-heading split">
      <h4>{label}</h4>
      {term && <span>카드 {term.items.length}개 · 교과 계획 <strong>
        {credits === null ? '확인 필요' : `${credits}학점`}
      </strong></span>}
    </div>
    {term?.items.length ? <ul className="plan-items">
      {term.items.map(item => <RoadmapItem key={item.id} item={item} action={roadmapId ? '관리' : '상세'} open={!term.incomplete && open} />)}
    </ul> : <p className="empty">{!term ? '학기 정보가 없습니다.' :
      term.incomplete ? '카드 정보를 확인할 수 없습니다.' : '등록된 계획이 없습니다.'}</p>}
    {roadmapId && term && !term.incomplete && <Link className="button secondary" to={`/courses?roadmapId=${roadmapId}&termId=${term.id}`}>교과 카드 추가</Link>}
    {!regular && term && openPlan && (canRemoveTerm(term)
      ? <button type="button" className="plan-action remove-term" onClick={() => openPlan({ year, term })}>학기 삭제</button>
      : <small className="term-help">{term.incomplete ? '카드 정보를 확인해 주세요.' : '학기를 삭제하려면 카드를 먼저 이동하거나 삭제하세요.'}</small>)}
  </section>;
}

export default function RoadmapBoard({ roadmapId, terms, token, onUnauthenticated, refresh, refreshGraduationSimulation, openPlan, onInspect, notice: planNotice }) {
  const { history, notice: historyNotice } = useCourseHistory(onInspect ? null : token, onUnauthenticated);
  const { years, issues } = buildBoard(terms);
  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState('');
  const board = useRef(null);
  const available = years.flatMap(y => y.columns.flat().map(s => s.term)).filter(t => t && !t.incomplete);

  function close(focusId) {
    setSelection(null);
    requestAnimationFrame(() => {
      const node = board.current;
      const card = node?.querySelector('[data-card="' + focusId + '"]');
      (card ?? node?.querySelector('[role="status"]'))?.focus();
    });
  }

  function onSaved(data, message, focusId) {
    refresh(data);
    setNotice(message);
    close(focusId);
  }

  function editCard(value) {
    setNotice('');
    setSelection(value);
  }

  return <section className="roadmap-board" ref={board}>
    {notice && <p role="status" tabIndex={-1} className="callout">{notice}</p>}
    {selection && <RoadmapItemDialog {...selection} terms={available} roadmapId={roadmapId} refreshGraduationSimulation={refreshGraduationSimulation}
      token={token} onUnauthenticated={onUnauthenticated} close={() => close(selection.item.id)} onSaved={onSaved} />}
    <div className="split">
      <h2>학기별 계획</h2>
      <p>계획 학점은 취득 학점에 포함되지 않습니다.</p>
    </div>
    {historyNotice}
    {issues.map(message => <p className="form-error" role="alert" key={message}>{message}</p>)}
    <OfficialRecords.Provider value={history?.records}>
    {years.map(({ year, columns }) => {
      const options = termOptions(terms, year);
      return <section key={year} className="plan-year">
        <div className="split year-heading">
          <h3>{year}학년</h3>
          {!onInspect && openPlan && (options.some(o => !o.disabled)
            ? <button type="button" className="plan-action" aria-label={year + '학년 학기 추가'}
                onClick={() => { setNotice(''); openPlan({ year, options }); }}>+ 학기 추가</button>
            : <small>추가 학기 모두 등록됨</small>)}
        </div>
        {planNotice?.year === year && <p role="status" id="plan-notice" tabIndex={-1} className="callout">{planNotice.message}</p>}
        <div className="term-grid">
          {columns.map(column => <div className="term-column" key={column[0].code}>
            {column.map(slot => <RoadmapTerm key={slot.term?.id ?? slot.code} year={year} slot={slot}
              roadmapId={onInspect ? undefined : roadmapId} openPlan={onInspect ? undefined : openPlan}
              open={onInspect ?? (refresh && editCard)} />)}
          </div>)}
        </div>
      </section>;
    })}
    </OfficialRecords.Provider>
  </section>;
}
