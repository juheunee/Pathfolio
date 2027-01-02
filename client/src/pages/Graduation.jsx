import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';
import NewRoadmapDialog from '../components/NewRoadmapDialog.jsx';
import RecognitionSimulator from '../components/RecognitionSimulator.jsx';
import { yearText } from '../trackInfo.js';
import { apiRequest, getMyRoadmaps, isRoadmapId } from '../api.js';
import { courseLabel, creditSummary, extraRequirements, pointAdvice, selectedRoadmap, status, unit, validReport, verdictBadge, verdictHeadline } from '../graduation.js';
import { unchosenTrackItems } from '../remainingRequirements.js';
import { NEW_ROADMAP_LINK } from '../newRoadmap.js';
import { withoutPages } from '../sourceText.js';
import Tip from '../components/Tip.jsx';
import { GENERAL_ELECTIVE_HELP, UNCHOSEN_TRACK_HELP, WITH_PLAN_HELP } from '../terms.js';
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
  return <div className="panel split" role="alert">{result.error.message}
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
    <NewRoadmapDialog {...props} />
    <Feedback result={maps} name="내 로드맵" />
    {items && (!map || !isRoadmapId(map.id) ? <section className="panel">
      {requested !== null ? <><h2>없는 로드맵이거나 볼 수 없는 로드맵이에요</h2>
        <Link className="button secondary" to="/roadmaps">내 로드맵</Link></>
        : <><h2>아직 로드맵이 없어요</h2>
          <p>로드맵을 만들면 계획대로 졸업할 수 있는지 계산해 드려요.</p>
          <Link className="button" to={NEW_ROADMAP_LINK}>로드맵 만들기</Link></>}
    </section> : <>
      <div className="grad-picker">
        <label>로드맵<select value={map.id} onChange={e => setParams({ roadmapId: e.target.value })}>
          {items.map(item => <option key={item.id} value={item.id}>{item.title}{item.isRepresentative && ' (대표)'}</option>)}
        </select></label>
        <b>{map.primaryTrack.name} / {map.secondaryTrack.name}</b>
        <Link className="button secondary" to={'/roadmaps/' + map.id + '/edit'}>로드맵 편집</Link>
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
        {s && <p className="grad-verdict"><span className="grad-badge" data-tone={badge.tone}>
          <Tip text={'학점, 교양, 비교과 포인트로 계산한 결과예요.' + (extras.length > 0 ? ' 캡스톤디자인과 산학협력은 아래에서 따로 확인해 주세요.' : '')}>{badge.label}</Tip></span></p>}
        <h2>{verdictHeadline(s, basis, p?.inProgressCredits ?? 0)}</h2>
        {unchosen > 0 && <p className="muted"><Tip text={UNCHOSEN_TRACK_HELP}>인정 트랙을 고르지 않은 과목 {unchosen}개</Tip></p>}
        {basis && summary && <Credits summary={summary} progress={p} />}
      </section>
      {basis && rows?.length > 0 && <Requirements rows={rows} simulation={s} courses={courses} />}
      {basis && s?.missingCourses.length > 0 && <MajorCandidates simulation={s} courses={courses} />}
      {basis && <RecognitionSimulator roadmapId={id} token={props.token} onUnauthenticated={props.onUnauthenticated} />}
      {extras.length > 0 && <ExtraRequirements items={extras} />}
      {p && <Activities progress={p} />}
      <details className="panel grad-source">
        <summary>적용 기준과 계산 근거</summary>
        {basis && <p>{basis.curriculumType}, {basis.admissionYearFrom}년{basis.admissionYearTo ? ' ~ ' + basis.admissionYearTo + '년' : ' 이후'} 입학자
          <br />{withoutPages(basis.sourceNote)}</p>}
        <p>개설 학기, 선수과목, 트랙 변경 시 재인정, 일반선택의 자유선택 인정 여부는 학교에 확인해 주세요.</p>
        {basis && p?.generalElective && <p><Tip text={GENERAL_ELECTIVE_HELP}>일반선택</Tip> {p.generalElective.actual} → {p.generalElective.withPlan}학점</p>}
        {s?.convertedToGeneralElective.map(c => <p key={c.code}>{c.name} ({c.code}) {c.credits}학점은 일반선택으로 계산했어요.</p>)}
        {s?.plannedAssignments.filter(c => c.assumed).map(c => <p key={c.itemId}>{c.code} {c.credits}학점은 {s.tracks.find(t => t.id === c.trackId)?.name}에 넣어 계산했어요.</p>)}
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
      {remaining > 0 && <b>{remaining}학점 부족</b>}
    </div>
    {progress && <>
      <div className="grad-bar" role="img" aria-label={'학점 구성: 취득, 수강 중, 계획, 부족 순으로 ' + values.join(', ')}>
        {segments.map((width, i) => <span key={i} style={{ width: width + '%' }} />)}
      </div>
      <ul>{['취득', '수강 중', '계획', '부족'].map((label, i) => (i < 3 || values[i] > 0)
        && <li key={label}>{label} <b>{values[i] ?? '—'}</b></li>)}</ul>
    </>}
  </div>;
}

function Requirements({ rows, simulation, courses }) {
  const [onlyMissing, setOnlyMissing] = useState(false);
  const missing = new Map(simulation?.missingCredits.map(m => [m.key, m.shortBy]));
  // 부족한 요건이 없으면 '부족' 칸과 추리기, 과목 검색 모두 생략
  const short = missing.size > 0;
  return <section className="panel grad-rows">
    <div className="split"><h2>영역별 졸업 요건</h2>
      {short && <div className="actions">
        <label><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} /> 부족한 요건만</label>
        <Link className="button" to={courses}>교과목 검색</Link>
      </div>}
    </div>
    <div className="grad-scroll"><table aria-label="현재와 계획 반영 후 졸업 요건 비교">
      <thead><tr>{['영역', '필요', '현재', '계획 반영', ...(short ? ['부족'] : []), '상태'].map(t => <th key={t}>{t === '계획 반영' ? <Tip text={WITH_PLAN_HELP}>{t}</Tip> : t}</th>)}</tr></thead>
      <tbody>{rows.filter(r => !simulation || !onlyMissing || missing.has(r.key)).map(r => {
        const u = unit(r.key);
        const state = status(r.metActual, r.metWithPlan);
        return <tr key={r.key} data-key={r.key}>
          <th scope="row">{r.label}</th><td>{r.required}{u}{r.exemption && <small className="grad-exempt"><Tip text={r.exemption}>같은 전공기초 예외</Tip></small>}</td><td>{r.actual}{u}</td>
          <td><b>{r.withPlan}{u}</b>{r.withPlan > r.actual && <small> +{r.withPlan - r.actual}</small>}</td>
          {short && <td>{missing.has(r.key) && <b className="grad-short">{missing.get(r.key)}{u}</b>}</td>}
          <td>{simulation ? <span className="grad-tag" data-state={state}>{state}</span> : '—'}</td>
        </tr>;
      })}</tbody>
    </table></div>
  </section>;
}

// 전공필수가 부족할 때 아직 듣지 않은 전공필수 과목. 누르면 교과목 화면에서 학기를 골라 추가
function MajorCandidates({ simulation, courses }) {
  const { missingCredits, tracks, missingCourses } = simulation;
  return <section className="panel grad-candidates">
      <h2><Tip text="모두 들을 필요는 없어요. 부족한 학점만큼 고르면 돼요.">아직 듣지 않은 전공필수</Tip></h2>
      <div className="grad-pair">{tracks.map(t => {
        const options = missingCourses.filter(c => c.trackId === t.id);
        const gap = missingCredits.find(m => m.key === 'TRACK_MAJOR_REQUIRED:' + t.id);
        return options.length > 0 && <div key={t.id}>
          <h3>{t.name} {gap && <b className="grad-short">{gap.shortBy}학점 부족</b>}</h3>
          {options.map(c => <Link key={c.courseId} to={courses + '&query=' + encodeURIComponent(c.code)}>
            <span>{c.name} {courseLabel(c) && <small className="grad-tag">{courseLabel(c)}</small>}</span>
            <small>{[c.code, c.credits + '학점', yearText(c.recommendedYear)].filter(Boolean).join(', ')}</small>
          </Link>)}
        </div>;
      })}</div>
    </section>;
}

// 학점 외 졸업 요건: 자동 판정 없이 적용 대상과 확인 필요만 안내(이슈 #71 ④)
function ExtraRequirements({ items }) {
  return <section className="panel grad-extra">
    <h2>학점 외 졸업 요건 <small className="grad-tag" data-state="확인 필요">확인 필요</small></h2>
    <p>위 계산에는 들어 있지 않아요. 학과 공지에서 확인해 주세요.</p>
    <ul>{items.map(item => <li key={item.key}>
      <b>{item.title}</b><span>{item.target}</span><small>{item.applies}</small>
    </li>)}</ul>
  </section>;
}

function Activities({ progress }) {
  const { extracurricular: points, pointGuide: guide, roadmapCompletion: cards } = progress;
  return <div className="grad-pair grad-activities">
    <section className="panel">
      <div className="split"><h2>비교과 포인트</h2><Link className="button secondary" to="/academic?tab=activity">활동 보기</Link></div>
      <p><b>{points.recognized}</b>{points.required != null && ` / ${points.required}`}</p>
      {points.required > 0 && <progress aria-label="비교과 포인트" max={points.required} value={Math.min(points.recognized, points.required)} />}
      {guide?.remainingPoints > 0 && <p>{pointAdvice(guide)}</p>}
    </section>
    <section className="panel">
      <div className="split"><h2><Tip text="로드맵에서 '계획 완료'로 표시한 카드의 비율이에요. 졸업 학점과는 따로 세요.">완료한 계획</Tip></h2></div>
      <p><b>{cards.completedItems}</b> / {cards.totalItems}</p>
      {cards.totalItems > 0 && <progress aria-label="완료한 계획" max={cards.totalItems} value={cards.completedItems} />}
    </section>
  </div>;
}
