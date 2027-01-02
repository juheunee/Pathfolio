import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import RecognitionSimulator from '../components/RecognitionSimulator.jsx';
import { yearText } from '../trackInfo.js';
import { apiRequest, getMyRoadmaps, isRoadmapId } from '../api.js';
import { courseLabel, creditSummary, extraRequirements, pointAdvice, selectedRoadmap, status, unit, validReport, verdictBadge, verdictHeadline } from '../graduation.js';
import { unchosenTrackItems } from '../remainingRequirements.js';
import { withoutPages } from '../sourceText.js';
import Tip from '../components/Tip.jsx';
import { GENERAL_ELECTIVE_HELP, RECOGNIZED_TRACK_HELP, WITH_PLAN_HELP } from '../terms.js';
import './graduation.css';

function useReport(path, { token, onUnauthenticated }) {
  const [state, setState] = useState({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const request = path ? apiRequest(path, { token, onUnauthenticated, signal })
      : getMyRoadmaps(token, onUnauthenticated);
    request.then(data => {
      if (signal.aborted) return;
      if (!path && !Array.isArray(data?.items)) throw new Error('로드맵 목록을 확인할 수 없습니다.');
      if (path && !validReport(path, data)) throw new Error('로드맵과 응답 내용을 확인해 주세요.');
      setState({ data });
    }).catch(error => {
      if (!signal.aborted && error.status !== 401) setState({ error });
    });
    return () => controller.abort();
  }, [path, token, onUnauthenticated, retry]);
  return { ...state, reload: () => { setState({}); setRetry(n => n + 1); } };
}

function Feedback({ result, name }) {
  if (result.data) return null;
  if (!result.error) return <p role="status">{name} 불러오는 중…</p>;
  return <div className="panel split" role="alert">{name} 조회 실패 · {result.error.message}
    <button className="button secondary" onClick={result.reload}>다시 시도</button>
  </div>;
}

export default function Graduation(props) {
  const [params, setParams] = useSearchParams();
  const maps = useReport(null, props);
  const requested = params.get('roadmapId');
  const items = maps.data?.items;
  const map = items && selectedRoadmap(items, requested);
  useEffect(() => {
    if (requested === null && map) setParams({ roadmapId: map.id }, { replace: true });
  }, [requested, map, setParams]);

  return <div className="graduation">
    <PageTitle title="졸업 시뮬레이션" />
    <Feedback result={maps} name="내 로드맵" />
    {items && (!map || !isRoadmapId(map.id) ? <section className="panel">
      {requested !== null ? <><h2>이 로드맵을 열 수 없습니다</h2>
        <p>주소와 접근 권한을 확인해 주세요.</p><Link to="/roadmaps">내 로드맵 보기</Link></>
        : <><h2>첫 로드맵으로 졸업 계획을 세워 보세요</h2>
          <p>트랙을 선택하고 로드맵을 만들면 현재 이수 내역과 계획을 비교할 수 있어요.</p>
          <Link className="button" to="/tracks/compare">트랙 비교하고 로드맵 만들기</Link></>}
    </section> : <>
      <div className="grad-picker">
        <label>비교할 로드맵<select value={map.id} onChange={e => setParams({ roadmapId: e.target.value })}>
          {items.map(item => <option key={item.id} value={item.id}>{item.title}{item.isRepresentative && ' · 대표'}</option>)}
        </select></label>
        <span>1트랙 <b>{map.primaryTrack.name}</b></span><span>2트랙 <b>{map.secondaryTrack.name}</b></span>
        <Link to={'/roadmaps/' + map.id + '/edit'}>로드맵 수정하기 →</Link>
      </div>
      <Report key={map.id} id={map.id} trackCodes={[map.primaryTrack.code, map.secondaryTrack.code]} {...props} />
    </>)}
  </div>;
}

function Report({ id, trackCodes, ...props }) {
  const root = '/roadmaps/' + id;
  const progress = useReport(root + '/progress', props);
  const simulation = useReport(root + '/graduation-simulation', props);
  const p = progress.data;
  const s = simulation.data;
  const basis = (s || p)?.basis;
  const rows = s?.requirements ?? p?.creditsByCategory;
  const summary = creditSummary(p, s);
  const courses = '/courses?roadmapId=' + id;
  const badge = verdictBadge(s, basis);
  const unchosen = unchosenTrackItems(s).length;
  const extras = extraRequirements(trackCodes, basis?.admissionYear);

  return <>
    <Feedback result={progress} name="학업 진행률" />
    <Feedback result={simulation} name="졸업 시뮬레이션" />
    {(p || s) && <>
      <section className="panel grad-summary">
        <div className="split">
          <span>{basis ? basis.admissionYear + '학번 · ' + basis.curriculumType : '적용 기준 없음'}</span>
          <small>{(s || p).notice || '학교 공식 판정 아님'}</small>
        </div>
        {s && <p className="grad-verdict"><span className="grad-badge" data-tone={badge.tone}>{badge.label}</span>
          <small>학점·교양·비교과 계산 기준{extras.length > 0 && ' · 캡스톤디자인·산학협력은 아래에서 따로 확인'}</small></p>}
        <h2>{verdictHeadline(s, basis, p?.inProgressCredits ?? 0)}</h2>
        {basis && s?.missingCredits.length > 0 && <p><a href="#shortfalls">부족 요건 {s.missingCredits.length}개 보기</a></p>}
        {unchosen > 0 && <p className="muted"><Tip text={RECOGNIZED_TRACK_HELP}>인정 트랙</Tip> 미선택 {unchosen}과목 · 부족한 트랙에 자동 배정해 계산했습니다. <Link to={root + '/edit'}>로드맵에서 고르기</Link></p>}
        {basis && summary && <Credits summary={summary} progress={p} />}
      </section>
      {basis && rows?.length > 0 && <Requirements rows={rows} simulation={s} />}
      {basis && <RecognitionSimulator roadmapId={id} token={props.token} onUnauthenticated={props.onUnauthenticated} />}
      {extras.length > 0 && <ExtraRequirements items={extras} />}
      {basis && s && <NextSteps simulation={s} courses={courses} root={root} />}
      {p && <Activities progress={p} />}
      <details className="panel grad-source">
        <summary>적용 기준과 계산 근거</summary>
        {basis && <p>{basis.curriculumType} · {basis.admissionYearFrom}년{basis.admissionYearTo ? ' ~ ' + basis.admissionYearTo + '년' : ' 이후'} 입학자
          <br />{withoutPages(basis.sourceNote)}</p>}
        <p>{(s || p).notice} · 개설 학기와 선수과목, 트랙 변경 시 재인정 및 일반선택의 자유선택 인정 여부는 학교에 확인해 주세요.</p>
        {basis && p?.generalElective && <p><Tip text={GENERAL_ELECTIVE_HELP}>일반선택</Tip> {p.generalElective.actual} → {p.generalElective.withPlan}학점 · 별도 필수 요건으로 판정하지 않습니다.</p>}
        {s?.convertedToGeneralElective.map(c => <p key={c.code}>{c.name} ({c.code}) · 일반선택 전환 {c.credits}학점</p>)}
        {s?.plannedAssignments.filter(c => c.assumed).map(c => <p key={c.itemId}>{c.code} · {c.credits}학점을 {s.tracks.find(t => t.id === c.trackId)?.name}에 배정한 것으로 가정했습니다.</p>)}
      </details>
    </>}
  </>;
}


function Credits({ summary, progress }) {
  const { actual, required, withPlan, remaining, segments } = summary;
  const values = [actual, progress?.inProgressCredits, progress?.plannedCredits, remaining];
  return <div className="grad-credits">
    <div className="grad-totals">
      <div>현재 취득 <strong>{actual}</strong> → <Tip text={WITH_PLAN_HELP}>계획 반영</Tip> <strong>{withPlan}</strong> / {required ?? '—'}학점</div>
      {remaining != null && <b>총학점 기준 {remaining}학점 남음</b>}
    </div>
    {progress && <>
      <div className="grad-bar" role="img" aria-label={'학점 구성 · 취득, 수강 중, 추가 계획, 남은 학점 순으로 ' + values.join(', ')}>
        {segments.map((width, i) => <span key={i} style={{ width: width + '%' }} />)}
      </div>
      <ul>{['취득', '수강 중', '추가 계획', '남은 학점'].map((label, i) =>
        <li key={label}>{label} <b>{values[i] ?? '—'}학점</b></li>)}</ul>
    </>}
  </div>;
}

function Requirements({ rows, simulation }) {
  const [onlyMissing, setOnlyMissing] = useState(false);
  const missing = new Map(simulation?.missingCredits.map(m => [m.key, m.shortBy]));
  return <section className="panel grad-rows">
    <div className="split"><h2>영역별 졸업 요건</h2>
      {simulation && <label><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} /> 부족한 요건만</label>}
    </div>
    <p>계획 반영 값에는 수강 중인 과목도 포함돼요. 서로 겹치는 요건의 부족량은 더하지 마세요.</p>
    <div className="grad-scroll"><table aria-label="현재와 계획 반영 후 졸업 요건 비교">
      <thead><tr>{['영역', '필요 기준', '현재', '계획 반영', '남은 요건', '상태'].map(t => <th key={t}>{t === '계획 반영' ? <Tip text={WITH_PLAN_HELP}>{t}</Tip> : t}</th>)}</tr></thead>
      <tbody>{rows.filter(r => !simulation || !onlyMissing || missing.has(r.key)).map(r => {
        const u = unit(r.key);
        const state = status(r.metActual, r.metWithPlan);
        return <tr key={r.key} data-key={r.key}>
          <th scope="row">{r.label}</th><td>{r.required}{u}{r.exemption && <small className="grad-exempt" title={r.exemption}> 같은 전공기초 예외</small>}</td><td>{r.actual}{u}</td>
          <td><b>{r.withPlan}{u}</b>{r.withPlan > r.actual && <small> +{r.withPlan - r.actual}</small>}</td>
          <td>{missing.has(r.key) ? missing.get(r.key) + u : '—'}</td>
          <td>{simulation ? <span className="grad-tag" data-state={state}>{state}</span> : '—'}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {simulation && onlyMissing && !missing.size && <p>부족한 요건이 없습니다.</p>}
  </section>;
}

function NextSteps({ simulation, courses, root }) {
  const { missingCredits, tracks, missingCourses } = simulation;
  return <>
    <section id="shortfalls" className="panel">
      <h2>계획 반영 후 남은 요건</h2>
      {missingCredits.length ? <ul className="grad-gaps">{missingCredits.map(m =>
        <li key={m.key}>{m.label} <b>{m.shortBy}{unit(m.key)}</b></li>)}</ul>
        : <p>계산 대상에서 더 보완할 요건이 없습니다.</p>}
      <div className="actions">
        <Link className="button" to={root + '/edit'}>로드맵 수정하기</Link>
        <Link className="button secondary" to={courses}>교과목 검색하기</Link>
        <Link to="/academic">학업 현황 확인하기</Link>
      </div>
    </section>
    {missingCourses.length > 0 && <section className="panel grad-candidates">
      <h2>전공필수 과목 후보</h2>
      <p>모두 이수할 필요는 없어요. 부족한 학점에 맞춰 과목을 고르고 검색 화면에서 학기를 선택하세요.</p>
      <div className="grad-pair">{tracks.map(t => {
        const options = missingCourses.filter(c => c.trackId === t.id);
        const gap = missingCredits.find(m => m.key === 'TRACK_MAJOR_REQUIRED:' + t.id);
        return options.length > 0 && <div key={t.id}>
          <h3>{t.name} {gap && <small>· {gap.shortBy}학점 부족</small>}</h3>
          {options.map(c => <Link key={c.courseId} to={courses + '&query=' + encodeURIComponent(c.code)}>
            <span>{c.name} {courseLabel(c) && <small className="grad-tag">{courseLabel(c)}</small>}</span>
            <small>{[c.code, c.credits + '학점', yearText(c.recommendedYear)].filter(Boolean).join(' · ')} ↗</small>
          </Link>)}
        </div>;
      })}</div>
    </section>}
  </>;
}

// 학점 외 졸업 요건: 자동 판정 없이 적용 대상과 확인 필요만 안내(이슈 #71 ④)
function ExtraRequirements({ items }) {
  return <section className="panel grad-extra">
    <h2>학점 외 졸업 요건 <small className="grad-tag" data-state="확인 필요">확인 필요</small></h2>
    <p>아래 요건은 졸업 판정 계산에 포함하지 않았어요. 충족 여부는 학과 공지와 학교에서 확인해 주세요.</p>
    <ul>{items.map(item => <li key={item.key}>
      <b>{item.title}</b><span>{item.target}</span><small>{item.applies}</small>
    </li>)}</ul>
  </section>;
}

function Activities({ progress }) {
  const { extracurricular: points, pointGuide: guide, roadmapCompletion: cards } = progress;
  return <div className="grad-pair grad-activities">
    <section className="panel">
      <h2>비교과 포인트</h2>
      <p>획득 {points.raw}포인트 · 인정 <b>{points.recognized}</b> / {points.required ?? '기준 없음'} 포인트</p>
      {guide && <p>{guide.remainingPoints ? guide.remainingPoints + '포인트 부족' : '포인트 기준 충족'} · 남은 {guide.remainingTerms}학기 동안 최대 {guide.maxAchievable}포인트 추가 가능<br />{pointAdvice(guide)}</p>}
      <details><summary>영역별 획득 포인트</summary>
        {points.byCategory.length ? points.byCategory.map(c => <p key={c.category}>{c.category} · {c.rawPoints}포인트</p>)
          : <p>비교과 활동 내역이 없습니다.</p>}
      </details>
    </section>
    <section className="panel">
      <h2>로드맵 카드 진행률</h2>
      {cards.totalItems ? <>
        <p><b>{cards.rate}%</b> · {cards.totalItems}개 중 {cards.completedItems}개 완료</p>
        <progress aria-label="로드맵 카드 완료율" max="100" value={cards.rate} />
      </> : <p>아직 등록된 카드가 없습니다.</p>}
      <p>카드 완료율과 졸업 학점은 별개예요. 직접 완료한 카드는 공식 취득 학점에 더해지지 않아요.</p>
    </section>
  </div>;
}
