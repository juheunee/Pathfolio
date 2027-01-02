import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBoard, courseCredits, expandTerm, findItemTermId, isCompletedTerm,
  isTermCollapsed, itemLabel, nextRegularTerm, summarizeTerm, summarizeYear, termSummaryText,
} from '../src/roadmapBoard.js';

const term = (id, termCode, planYear = 1, items = []) => ({ id, termCode, planYear, items });
const slots = board => board.years.flatMap(year => year.columns.flat());

test('missing regular semesters have display slots without fabricated IDs', () => {
  const board = buildBoard([term('31', '2', 3)]);
  assert.equal(board.years.length, 4);
  assert.deepEqual(slots(board).map(s => s.code), ['1', '2', '1', '2', '1', '2', '1', '2']);
  assert.deepEqual(slots(board).filter(s => s.term).map(s => s.term.id), ['31']);
  assert.deepEqual(slots(board)[5].term.items, []);
});

test('additional semesters use roadmap order regardless of response order', () => {
  const terms = [term('5', 'SANGSANG'), term('4', 'WINTER'), term('8', '2', 2),
    term('2', 'SUMMER'), term('3', '2'), term('1', '1')];
  assert.deepEqual(slots(buildBoard(terms)).filter(s => s.term).map(s => s.term.id), ['1', '2', '3', '4', '5', '8']);
});

test('card order is stable by sortOrder and numeric ID and leaves the response intact', () => {
  const items = ['10', '2', '5'].map(id => ({ id, termId: '1', sortOrder: id === '5' ? 0 : 1 }));
  const [slot] = slots(buildBoard([term('1', '1', 1, items)]));
  assert.deepEqual(slot.term.items.map(item => item.id), ['5', '2', '10']);
  assert.deepEqual(items.map(item => item.id), ['10', '2', '5']);
});

test('invalid terms, duplicate IDs and misplaced cards cannot overwrite or double-count plans', () => {
  const card = { id: '3', termId: '1', kind: 'COURSE', credits: 3 };
  const board = buildBoard([null, term('1', '1', 1, [card, null, card, { id: '9' }]),
    term('2', '2', 1, [card]), term('1', '2', 2), term('8', '1')]);
  const [first, second] = slots(board);
  assert.deepEqual(first.term.items, [card]);
  assert.equal(first.term.incomplete, true);
  assert.deepEqual(second.term.items, []);
  assert.equal(board.issues.length, 3);
});

test('only course cards count towards planned credits, including completed plans', () => {
  const cards = ['COURSE', 'EXTRACURRICULAR', 'ACADEMIC_PROGRAM', 'EXTERNAL', 'OTHER']
    .map(kind => ({ kind, credits: 3, isCompleted: true }));
  assert.deepEqual(cards.map(c => itemLabel(c.kind)), ['교과', '비교과', '학사제도', '교외활동', '유형 확인 필요']);
  assert.equal(courseCredits(cards), 3);
  assert.equal(courseCredits([]), 0);
  assert.equal(courseCredits([...cards, { kind: 'COURSE', credits: null }]), null);
});

test('이수 완료 학기는 공식 원장 EARNED 기준으로만 판정하고 계획 완료·재수강·현재 학기·원장 미조회 상태는 접지 않는다', () => {
  const records = new Map([
    ['c1', { courseId: 'c1', status: 'EARNED' }],
    ['c2', { courseId: 'c2', status: 'EARNED' }],
    ['c3', { courseId: 'c3', status: 'IN_PROGRESS' }],
    ['c4', { courseId: 'c4', status: 'RETAKING' }],
    ['c5', { courseId: 'c5', status: 'FAILED' }],
  ]);
  const current = { planYear: 3, termCode: '2' };
  const course = (id, courseId, extra = {}) => ({ id, termId: '1', kind: 'COURSE', courseId, credits: 3, ...extra });

  // 과거 학기의 모든 교과가 공식 EARNED이면 기타 활동이 함께 있어도 이수 완료 학기로 판정
  const earnedPast = term('1', '1', 1, [course('1', 'c1'), { id: '2', termId: '1', kind: 'EXTERNAL', customTitle: '동아리' }]);
  assert.equal(isCompletedTerm(earnedPast, records, current), true);
  assert.equal(isCompletedTerm(earnedPast, records, null), true);

  // 과거 계절학기도 공식 원장 EARNED가 확정된 경우에만 완료로 판정하고 미확정 계획은 접지 않음
  assert.equal(isCompletedTerm(term('2', 'SUMMER', 2, [course('3', 'c2')]), records, current), true);
  assert.equal(isCompletedTerm(term('3', 'SUMMER', 2, [course('4', 'c99', { isCompleted: true })]), records, current), false);

  // 계획 완료(isCompleted) 체크만으로는 공식 이수 완료 학기가 되지 않음
  assert.equal(isCompletedTerm(term('4', '1', 1, [course('5', 'c99', { isCompleted: true })]), records, current), false);
  assert.equal(isCompletedTerm(term('5', '1', 1, [{ id: '6', termId: '5', kind: 'EXTERNAL', isCompleted: true }]), records, current), false);
  assert.equal(isCompletedTerm(term('6', '1', 1, []), records, current), false);

  // 수강 중·재수강 중·미이수 과목이 하나라도 있으면 완료 아님
  assert.equal(isCompletedTerm(term('7', '1', 1, [course('7', 'c1'), course('8', 'c3')]), records, current), false);
  assert.equal(isCompletedTerm(term('8', '1', 1, [course('9', 'c1'), course('10', 'c4')]), records, current), false);
  assert.equal(isCompletedTerm(term('9', '1', 1, [course('11', 'c1'), course('12', 'c5')]), records, current), false);

  // 기존 C+ 이수 과목의 재수강 계획(isRetake)은 원장이 EARNED여도 완료 학기로 접지 않음
  assert.equal(isCompletedTerm(term('10', '1', 4, [course('13', 'c1', { isRetake: true })]), records, null), false);

  // 현재·미래 학기는 원장 상태와 무관하게 자동 접힘 대상이 아님
  assert.equal(isCompletedTerm(term('11', '2', 3, [course('14', 'c1')]), records, current), false);
  assert.equal(isCompletedTerm(term('12', '1', 4, [course('15', 'c1')]), records, current), false);

  // 원장이 없거나(관리자·타인 로드맵·조회 실패) 불완전한 학기 데이터는 접지 않음
  assert.equal(isCompletedTerm(earnedPast, null, current), false);
  assert.equal(isCompletedTerm(earnedPast, new Map(), current), false);
  assert.equal(isCompletedTerm({ ...earnedPast, incomplete: true }, records, current), false);
});

test('학기 및 학년 요약은 교과 수·학점·기타 활동 수와 현재/완료 상태를 구분한다', () => {
  const records = new Map([
    ['c1', { courseId: 'c1', status: 'EARNED' }],
    ['c2', { courseId: 'c2', status: 'EARNED' }],
    ['c3', { courseId: 'c3', status: 'IN_PROGRESS' }],
  ]);
  const current = { planYear: 3, termCode: '2' };
  const terms = [
    term('11', '1', 1, [
      { id: '1', termId: '11', kind: 'COURSE', courseId: 'c1', credits: 3 },
      { id: '2', termId: '11', kind: 'EXTERNAL', customTitle: '해커톤' },
    ]),
    term('12', '2', 1, [{ id: '3', termId: '12', kind: 'COURSE', courseId: 'c2', credits: 3 }]),
    term('32', '2', 3, [{ id: '4', termId: '32', kind: 'COURSE', courseId: 'c3', credits: 3 }]),
    term('41', '1', 4, [{ id: '5', termId: '41', kind: 'EXTRACURRICULAR', title: '특강' }]),
  ];
  const board = buildBoard(terms);
  const year1 = summarizeYear(board.years[0].columns, records, current);
  const year3 = summarizeYear(board.years[2].columns, records, current);
  const year4 = summarizeYear(board.years[3].columns, records, current);
  assert.deepEqual(year1, { hasCurrent: false, allCompleted: true });
  assert.deepEqual(year3, { hasCurrent: true, allCompleted: false });
  assert.deepEqual(year4, { hasCurrent: false, allCompleted: false });

  const s11 = summarizeTerm(board.years[0].columns[0][0].term, records, current);
  assert.equal(termSummaryText(s11), '교과 1과목, 3학점, 기타 활동 1개');
  assert.equal(termSummaryText(summarizeTerm(board.years[0].columns[1][0].term, records, current)), '교과 1과목, 3학점');
  assert.equal(termSummaryText(summarizeTerm(board.years[3].columns[0][0].term, records, current)), '기타 활동 1개');
  assert.equal(termSummaryText(summarizeTerm(term('99', '2', 4, []))), '');
  assert.equal(termSummaryText({ ...s11, credits: null }), '교과 1과목, 학점 확인 필요, 기타 활동 1개');
  assert.equal(termSummaryText(s11, true), '카드 2개, 합계 확인 필요');
});

test('RoadmapBoard SSR: 이수 완료 학기는 기본 접힘으로 요약 표시되고 현재·계획 학기·focusTerm·공용 모드를 안전하게 렌더링한다', async t => {
  const { createServer } = await import('vite');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: Board } = await server.ssrLoadModule('/src/components/RoadmapBoard.jsx');

  const records = new Map([
    ['c1', { courseId: 'c1', status: 'EARNED' }],
    ['c2', { courseId: 'c2', status: 'EARNED' }],
    ['c3', { courseId: 'c3', status: 'IN_PROGRESS' }],
  ]);
  const terms = [
    term('11', '1', 1, [
      { id: '1', termId: '11', kind: 'COURSE', courseId: 'c1', courseCode: 'CTE0001', title: '컴퓨터프로그래밍', credits: 3 },
      { id: '2', termId: '11', kind: 'COURSE', courseId: 'c2', courseCode: 'GEN0926', title: '사고와표현', credits: 3 },
      { id: '3', termId: '11', kind: 'EXTERNAL', customTitle: '신입생 세미나', isCompleted: true },
    ]),
    term('32', '2', 3, [
      { id: '4', termId: '32', kind: 'COURSE', courseId: 'c3', courseCode: 'V024005', title: '웹프레임워크2', credits: 3 },
    ]),
    term('41', '1', 4, [
      { id: '5', termId: '41', kind: 'COURSE', courseId: 'c1', courseCode: 'CTE0001', title: '컴퓨터프로그래밍', credits: 3, isRetake: true },
      { id: '6', termId: '41', kind: 'COURSE', courseId: 'c9', courseCode: 'V020020', title: '캡스톤디자인', credits: 3, recognizedTrackId: null, isCompleted: true },
    ]),
    term('42', '2', 4, []),
  ];
  const currentTerm = { planYear: 3, termCode: '2' };

  // 0) 이수 내역 조회 중(historyLoading)에는 학기 칸을 먼저 펼치지 않고 로딩 안내만 표시
  const loadingHtml = renderToStaticMarkup(createElement(Board, {
    roadmapId: '10', terms, token: 'test-token', currentTerm, refresh: () => {},
  }));
  assert.match(loadingHtml, /학기별 계획을 불러오는 중입니다\./);
  assert.doesNotMatch(loadingHtml, /id="term-11"|class="board-toolbar"/);

  // 1) 재학생 편집 모드: 1-1 접힘 + 요약 표시, 3-2 현재 학기 펼침, 4-1 계획 학기 펼침 + 핵심 상태 유지
  const studentHtml = renderToStaticMarkup(createElement(Board, {
    roadmapId: '10', terms, records, currentTerm, refresh: () => {}, unchosen: ['6'],
  }));
  assert.match(studentHtml, /id="roadmap-year-4" tabindex="-1"/);
  assert.match(studentHtml, /id="term-11"[^>]*term-completed term-collapsed/);
  assert.match(studentHtml, /aria-expanded="false"[^>]*aria-controls="term-body-11"/);
  assert.match(studentHtml, /공식 이수 완료/);
  assert.match(studentHtml, /교과 2과목, 6학점, 기타 활동 1개/);
  assert.match(studentHtml, /완료 학기 모두 펼치기/);
  assert.doesNotMatch(studentHtml, /개 학기 중 .*개 접힘|개 학기 모두 펼침/);
  assert.doesNotMatch(studentHtml, /id="term-body-11"/);
  assert.doesNotMatch(studentHtml, /신입생 세미나/);
  // 빈 학기(4-2)는 제목 아래 요약을 생략하고 본문 안내만 표시
  assert.doesNotMatch(studentHtml, /등록된 계획 없음/);
  assert.match(studentHtml, /등록된 계획이 없습니다\./);

  assert.match(studentHtml, /id="term-32"[^>]*term-current/);
  assert.match(studentHtml, /현재 학기/);
  assert.match(studentHtml, /웹프레임워크2/);
  assert.match(studentHtml, /공식 수강 중/);
  assert.match(studentHtml, /재수강 계획/);
  assert.match(studentHtml, /인정 트랙 미선택/);
  assert.match(studentHtml, /계획 완료/);
  // 반복되는 노출형 '관리' 텍스트 대신 sr-only 안내와 화살표 단서 사용
  assert.match(studentHtml, /<span class="sr-only"> 관리<\/span>/);
  assert.match(studentHtml, /class="item-chevron"/);

  // 2) focusTerm이 이수 완료 학기(1-1)를 가리키면 자동으로 펼쳐지고, 카드별 '공식 이수 완료' 반복은 생략
  const focusedHtml = renderToStaticMarkup(createElement(Board, {
    roadmapId: '10', terms, records, currentTerm, focusTerm: '11', refresh: () => {},
  }));
  assert.match(focusedHtml, /aria-expanded="true"[^>]*aria-controls="term-body-11"/);
  assert.match(focusedHtml, /id="term-body-11"/);
  assert.match(focusedHtml, /신입생 세미나/);
  assert.equal((focusedHtml.match(/공식 이수 완료/g) ?? []).length, 1);

  // 3) 관리자 모드(admin=true)와 공유 로드맵 상세(onInspect)에서는 token/records가 있어도 로딩 대기나 자동 접힘을 하지 않음
  const adminHtml = renderToStaticMarkup(createElement(Board, {
    roadmapId: '10', terms, token: 'test-token', records, currentTerm, admin: true, refresh: () => {},
  }));
  assert.doesNotMatch(adminHtml, /term-collapsed|aria-expanded=|학기별 계획을 불러오는 중입니다/);
  assert.match(adminHtml, /신입생 세미나/);

  const sharedHtml = renderToStaticMarkup(createElement(Board, {
    terms, token: 'test-token', records, onInspect: () => {},
  }));
  assert.doesNotMatch(sharedHtml, /term-collapsed|aria-expanded=|완료 학기 모두|학기별 계획을 불러오는 중입니다/);
  assert.match(sharedHtml, /신입생 세미나/);
  assert.match(sharedHtml, /<span class="sr-only"> 상세<\/span>/);
});

test('접힘 상태 오버라이드와 카드 저장·이동 후 대상 학기 자동 펼침', () => {
  const completedSummary = { isCompleted: true };
  const plannedSummary = { isCompleted: false };

  // 기본 상태: 완료 학기 접힘, 계획 학기 펼침, 비활성화 모드(관리자·공유)에서는 접히지 않음
  assert.equal(isTermCollapsed('11', completedSummary, {}, true), true);
  assert.equal(isTermCollapsed('41', plannedSummary, {}, true), false);
  assert.equal(isTermCollapsed('11', completedSummary, {}, false), false);

  // 저장·이동된 카드가 속한 접힌 학기를 찾아 자동으로 펼침
  const updatedTerms = [
    term('11', '1', 1, [{ id: '69', termId: '11', kind: 'EXTERNAL', customTitle: '인턴십' }]),
    term('41', '1', 4, []),
  ];
  const targetTermId = findItemTermId(updatedTerms, '69');
  assert.equal(targetTermId, '11');
  assert.equal(findItemTermId(updatedTerms, '999'), null);

  const nextOverrides = expandTerm({ 11: true }, targetTermId);
  assert.equal(isTermCollapsed('11', completedSummary, nextOverrides, true), false);
  assert.equal(expandTerm(nextOverrides, '11'), nextOverrides);
});

test('다음 정규 학기: 계절학기를 건너뛰고 4학년 2학기 다음은 없음', () => {
  const next = (planYear, termCode) => nextRegularTerm({ planYear, termCode });
  assert.deepEqual(next(3, '1'), { planYear: 3, termCode: '2' });
  assert.deepEqual(next(3, 'SUMMER'), { planYear: 3, termCode: '2' });
  for (const code of ['2', 'WINTER', 'SANGSANG']) assert.deepEqual(next(3, code), { planYear: 4, termCode: '1' });
  assert.equal(next(4, '2'), null);
  assert.equal(nextRegularTerm(null), null);
});
