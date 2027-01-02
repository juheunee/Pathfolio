import CourseStatus, { useCourseHistory } from './CourseStatus.jsx';
import { statusLabels } from '../academicRecords.js';
import { canRemoveTerm, termOptions } from '../roadmapPlans.js';
import ActivityDialog, { usePrograms } from './ActivityDialog.jsx';
import { programMeta } from '../activityCards.js';
import React, { useEffect, useRef, useState } from 'react';
import LastReflection, { useLastReflection } from './LastReflection.jsx';
import RoadmapItemDialog from './RoadmapItemDialog.jsx';
import {
  buildBoard, expandTerm, findItemTermId, isTermCollapsed,
  itemLabel, nextRegularTerm, summarizeTerm, summarizeYear, termSummaryText,
} from '../roadmapBoard.js';
import { TERM_LABELS } from '../trackInfo.js';
import { TermEvents, useAcademicEvents } from './AcademicEvents.jsx';
import { termEvents } from '../academicEvents.js';

const BoardData = React.createContext(null);
const programFor = (programs, item) => programs[item.kind]?.get(item.programId ?? item.academicProgramId);

function LockIcon() {
  return <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
    <rect x="3" y="7" width="10" height="8" rx="2" /><path d="M5 7V4a3 3 0 0 1 6 0v3M8 10v2" />
  </svg>;
}

function RoadmapItem({ item, open, action, termCompleted }) {
  const { programs, records, unchosen } = React.useContext(BoardData);
  const program = programFor(programs, item);
  const course = item.kind === 'COURSE';
  const official = records?.get(item.courseId);
  const title = typeof item.title === 'string' && item.title.trim()
    ? item.title : item.kind === 'EXTERNAL' && typeof item.customTitle === 'string' && item.customTitle.trim();
  const displayTitle = title || '제목 확인 필요';
  // 이수 완료 학기에서는 학기 요약에 '공식 이수 완료'를 올리고 카드별 반복 배지는 생략한다.
  const showOfficial = course && official && !(termCompleted && official.status === 'EARNED' && !item.isRetake);
  const officialLabel = official && (official.status === 'EARNED'
    ? '공식 이수'
    : '공식 ' + statusLabels[official.status]);
  const hasCourseMeta = course && (
    typeof item.courseCode === 'string'
    || (Number.isFinite(item.credits) && item.credits >= 0)
    || item.isRetake === true
    || (!item.recognizedTrackId && unchosen?.includes(item.id))
    || showOfficial
  );
  return <li className="plan-item" data-interactive={open ? 'true' : undefined}>
    <span className="badge" data-kind={item.kind}>{itemLabel(item.kind)}</span>
    <div className="plan-content">
      {open ? <button type="button" className="item-trigger" data-card={item.id} aria-haspopup="dialog"
        onClick={() => open({ item, title: displayTitle })}>
        <strong>{displayTitle}</strong><span className="sr-only"> {action}</span>
      </button> : <strong>{displayTitle}</strong>}
      {program && <div className="plan-meta">{programMeta(program)}</div>}
      {hasCourseMeta && <div className="plan-meta">
        {typeof item.courseCode === 'string' && <span>{item.courseCode}</span>}
        {Number.isFinite(item.credits) && item.credits >= 0 && <span>{item.credits}학점</span>}
        {item.isRetake === true && <span className="course-status" data-retake="true">재수강 계획</span>}
        {!item.recognizedTrackId && unchosen?.includes(item.id) && <span className="course-status planned">인정 트랙 미선택</span>}
        {showOfficial && <CourseStatus status={{
          label: officialLabel, locked: official.status !== 'FAILED' && !item.isRetake,
        }} />}
      </div>}
      {typeof item.resultNote === 'string' && item.resultNote.trim() && <p>{item.resultNote}</p>}
    </div>
    {item.isCompleted === true && <span className="plan-done">계획 완료</span>}
    {open && <span className="item-chevron" aria-hidden="true">›</span>}
  </li>;
}

function RoadmapTerm({ year, slot, roadmapId, open, openPlan, add, summary, collapsed, canToggle, onToggle, lastReflection }) {
  const { code, regular, term } = slot;
  const { schedule } = React.useContext(BoardData);
  const label = TERM_LABELS[code] + (code === 'SUMMER' || code === 'WINTER' ? ' 계절학기' : '');
  const bodyId = term ? `term-body-${term.id}` : undefined;
  const summaryText = term ? termSummaryText(summary, term.incomplete) : '';
  const classes = [
    'panel', 'term',
    !regular && 'extra-term',
    summary.isCompleted && 'term-completed',
    summary.isCurrent && 'term-current',
    collapsed && 'term-collapsed',
  ].filter(Boolean).join(' ');

  return <section id={roadmapId && term ? 'term-' + term.id : undefined} tabIndex={roadmapId ? -1 : undefined}
    className={classes} aria-label={`${year}학년 ${label}`}>
    <div className="term-heading">
      <div className="term-heading-info">
        <div className="term-title-row">
          <h4>
            {canToggle ? <button type="button" className="term-toggle" aria-expanded={!collapsed}
              aria-controls={bodyId} onClick={() => onToggle(term.id, !collapsed)}>
              {label}
            </button> : label}
          </h4>
          {summary.isCompleted && <span className="term-badge official-done"><LockIcon />공식 이수 완료</span>}
          {summary.isCurrent && <span className="term-badge current-term">현재 학기</span>}
        </div>
        {summaryText && <span className="term-summary">{summaryText}</span>}
      </div>
      {canToggle && <span className="term-toggle-cue" aria-hidden="true">{collapsed ? '펼치기 ▸' : '접기 ▾'}</span>}
    </div>
    {!collapsed && <div id={bodyId} className="term-body">
      <TermEvents items={termEvents(schedule, year, code)} />
      {lastReflection && <LastReflection text={lastReflection} />}
      {term?.items.length ? <ul className="plan-items">
        {term.items.map(item => <RoadmapItem key={item.id} item={item} action={roadmapId ? '관리' : '상세'}
          open={!term.incomplete && open} termCompleted={summary.isCompleted} />)}
      </ul> : <p className="empty">{!term ? '학기 정보가 없습니다.' :
        term.incomplete ? '카드 정보를 확인할 수 없습니다.' : '등록된 계획이 없습니다.'}</p>}
      {roadmapId && term && !term.incomplete && <button className="button secondary" type="button"
        onClick={() => add(term.id)} aria-haspopup="dialog">카드 추가</button>}
      {!regular && term && openPlan && (canRemoveTerm(term)
        ? <button type="button" className="plan-action remove-term" onClick={() => openPlan({ year, term })}>학기 삭제</button>
        : <small className="term-help">{term.incomplete ? '카드 정보를 확인해 주세요.' : '학기를 삭제하려면 카드를 먼저 이동하거나 삭제하세요.'}</small>)}
    </div>}
  </section>;
}

export default function RoadmapBoard({
  roadmapId, terms, token, onUnauthenticated, refresh, refreshGraduationSimulation,
  openPlan, onInspect, notice: planNotice, unchosen, admin = false, currentTerm = null,
  focusTerm = null, records: providedRecords,
  hint = '계획 학점은 취득 학점에 포함되지 않습니다.',
}) {
  const ownBoard = Boolean(roadmapId && !admin && !onInspect);
  const { history, loading: historyLoading, notice: historyNotice } = useCourseHistory(
    ownBoard && !providedRecords ? token : null, onUnauthenticated,
  );
  const records = ownBoard ? (providedRecords ?? history?.records ?? null) : null;
  const activeCurrentTerm = ownBoard ? currentTerm : null;
  const { years, issues } = buildBoard(terms);
  const schedule = useAcademicEvents(ownBoard ? token : null, onUnauthenticated);
  // 학적이 없는 계정은 학기 칸의 학년도를 알 수 없어 일정과 안내 모두 생략
  const noEvents = schedule.admissionYear != null && !years.some(({ year, columns }) =>
    columns.flat().some(slot => termEvents(schedule, year, slot.code).length));
  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState('');
  const [overrides, setOverrides] = useState(() => (focusTerm ? { [focusTerm]: false } : {}));
  const board = useRef(null);
  const focusedTerm = useRef(null);
  const available = years.flatMap(y => y.columns.flat().map(s => s.term)).filter(t => t && !t.incomplete);

  const [adding, setAdding] = useState(null);
  const [kind, setKind] = useState('COURSE');
  const nextTerm = nextRegularTerm(activeCurrentTerm);
  const lastReflection = useLastReflection(nextTerm ? token : null, onUnauthenticated);
  const auth = { token, onUnauthenticated };
  const needed = type => !onInspect && ((adding && kind === type)
    || available.some(t => t.items.some(item => item.kind === type)));
  const catalogs = {
    EXTRACURRICULAR: usePrograms('EXTRACURRICULAR', needed('EXTRACURRICULAR'), auth),
    ACADEMIC_PROGRAM: usePrograms('ACADEMIC_PROGRAM', needed('ACADEMIC_PROGRAM'), auth),
  };
  const programs = Object.fromEntries(Object.entries(catalogs).map(([type, catalog]) =>
    [type, new Map(catalog.items?.map(p => [p.id, p]))]));

  useEffect(() => {
    if (!focusTerm) return;
    setOverrides(prev => expandTerm(prev, focusTerm));
  }, [focusTerm]);

  useEffect(() => {
    if (!focusTerm || historyLoading || focusedTerm.current === focusTerm) return;
    const target = document.getElementById('term-' + focusTerm);
    if (!target) return;
    focusedTerm.current = focusTerm;
    requestAnimationFrame(() => {
      target.focus();
      target.scrollIntoView({ block: 'center' });
    });
  }, [focusTerm, historyLoading]);

  const termSummaries = new Map();
  for (const { columns } of years) {
    for (const slot of columns.flat()) {
      if (slot.term) termSummaries.set(slot.term.id, summarizeTerm(slot.term, records, activeCurrentTerm));
    }
  }
  const completedIds = ownBoard
    ? [...termSummaries.entries()].filter(([, summary]) => summary.isCompleted).map(([id]) => id)
    : [];
  const isCollapsed = termId => isTermCollapsed(termId, termSummaries.get(termId), overrides, ownBoard);
  const collapsedCompletedCount = completedIds.filter(id => isCollapsed(id)).length;
  const allCompletedExpanded = completedIds.length > 0 && collapsedCompletedCount === 0;

  function toggleTerm(termId, nextCollapsed) {
    setOverrides(prev => ({ ...prev, [termId]: nextCollapsed }));
  }

  function toggleAllCompleted() {
    const nextCollapsed = allCompletedExpanded;
    setOverrides(prev => {
      const next = { ...prev };
      for (const id of completedIds) next[id] = nextCollapsed;
      return next;
    });
  }

  function scrollToYear(year) {
    const target = document.getElementById('roadmap-year-' + year);
    if (!target) return;
    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    target.scrollIntoView({ behavior, block: 'start' });
    target.focus({ preventScroll: true });
  }

  function close(focusId) {
    setSelection(null);
    requestAnimationFrame(() => {
      const node = board.current;
      const card = focusId ? node?.querySelector('[data-card="' + focusId + '"]') : null;
      const target = card ?? node?.querySelector('[role="status"]');
      target?.focus();
      if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'nearest' });
    });
  }

  function onSaved(data, message, focusId) {
    const savedTermId = findItemTermId(data?.terms, focusId);
    if (savedTermId) setOverrides(prev => expandTerm(prev, savedTermId));
    setAdding(null);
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
    {adding && <ActivityDialog roadmapId={roadmapId} terms={available} initialTerm={adding}
      auth={auth} catalogs={catalogs} kind={kind} setKind={setKind} close={() => setAdding(null)}
      refreshGraduationSimulation={refreshGraduationSimulation} onSaved={onSaved} />}
    {selection && <RoadmapItemDialog {...selection} program={programFor(programs, selection.item)}
      terms={available} roadmapId={roadmapId} refreshGraduationSimulation={refreshGraduationSimulation}
      token={token} onUnauthenticated={onUnauthenticated} close={() => close(selection.item.id)} onSaved={onSaved} />}
    <div className="roadmap-board-header">
      <div className="split">
        <h2>학기별 계획</h2>
        {hint && <p>{hint}</p>}
      </div>
      {!historyLoading && <div className="board-toolbar split">
        <div className="year-nav" role="group" aria-label="학년 바로가기">
          {years.map(({ year, columns }) => {
            const yearSummary = summarizeYear(columns, records, activeCurrentTerm);
            return <button key={year} type="button"
              className={`year-jump${yearSummary.hasCurrent ? ' is-current' : ''}${yearSummary.allCompleted ? ' is-completed' : ''}`}
              onClick={() => scrollToYear(year)}>
              <span>{year}학년</span>
              {yearSummary.hasCurrent && <span className="year-jump-tag">현재</span>}
              {!yearSummary.hasCurrent && yearSummary.allCompleted && <span className="year-jump-tag">완료</span>}
            </button>;
          })}
        </div>
        {completedIds.length > 0 && <button type="button" className="plan-action board-fold-toggle" onClick={toggleAllCompleted}>
          {allCompletedExpanded ? '완료 학기 모두 접기' : '완료 학기 모두 펼치기'}
        </button>}
      </div>}
    </div>
    {historyLoading ? <p role="status">학기별 계획을 불러오는 중입니다.</p> : <>
      {historyNotice}
      {schedule.error && <p role="alert">학사일정 조회 실패 · {schedule.error.message}{' '}
        <button type="button" className="button secondary" onClick={schedule.reload}>다시 조회</button></p>}
      {noEvents && <p className="muted">이 로드맵의 학기에 등록된 학사일정이 없습니다.</p>}
      {issues.map(message => <p className="form-error" role="alert" key={message}>{message}</p>)}
      {Object.entries(catalogs).map(([type, catalog]) => catalog.error && needed(type) && !adding &&
        <p key={type} role="alert">{itemLabel(type)} 부가 정보 조회 실패 · {catalog.error.message}
          <button type="button" className="button secondary" onClick={catalog.reload}>다시 조회</button>
        </p>)}
      <BoardData.Provider value={{ programs, records, schedule, unchosen }}>
      {years.map(({ year, columns }) => {
        const options = termOptions(terms, year);
        return <section key={year} id={`roadmap-year-${year}`} tabIndex={-1} className="plan-year">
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
              {column.map(slot => {
                const summary = slot.term
                  ? termSummaries.get(slot.term.id)
                  : summarizeTerm(null);
                const canToggle = Boolean(ownBoard && slot.term && !slot.term.incomplete && slot.term.items.length > 0);
                const collapsed = canToggle && isCollapsed(slot.term.id);
                return <RoadmapTerm key={slot.term?.id ?? slot.code} year={year} slot={slot}
                  summary={summary} collapsed={collapsed} canToggle={canToggle} onToggle={toggleTerm}
                  lastReflection={nextTerm?.planYear === year && nextTerm.termCode === slot.code ? lastReflection : null}
                  add={id => { setNotice(''); setKind('COURSE'); setAdding(id); }}
                  roadmapId={onInspect ? undefined : roadmapId} openPlan={onInspect ? undefined : openPlan}
                  open={onInspect ?? (refresh && editCard)} />;
              })}
            </div>)}
          </div>
        </section>;
      })}
      </BoardData.Provider>
    </>}
  </section>;
}
