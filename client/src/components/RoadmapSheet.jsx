import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { getAcademicRecords } from '../api.js';
import { loadSimulation } from '../remainingRequirements.js';
import { sheetGoals, sheetImage, sheetRequirements, sheetYears } from '../roadmapSheet.js';
import { useHome } from './HomeCard.jsx';
import css from './roadmapSheet.css?inline';
import SharingDialog from './SharingDialog.jsx';

const columns = { actual: '현재', withPlan: '계획 포함', required: '졸업 기준' };

// A4 가로 한 장. 이미지와 인쇄에 같은 모양이 나오도록 스타일을 요소 안에 함께 둠
export function Sheet({ ref, roadmap, person, records, requirements, currentTerm, grades }) {
  const goals = sheetGoals(roadmap.milestones);
  const needs = sheetRequirements(requirements);
  return <div className="sheet" ref={ref}>
    <style>{css}</style>
    <div className="sheet-head">
      <div>
        <h1>{roadmap.title}</h1>
        <p>{[roadmap.primaryTrack, roadmap.secondaryTrack, roadmap.job].filter(Boolean).map(part => part.name).join(' / ')}</p>
        {person && <p className="sheet-person">{person}</p>}
      </div>
      {needs.length > 0 && <table className="sheet-needs">
        <thead><tr><td />{needs.map(need => <th key={need.name}>{need.name}</th>)}</tr></thead>
        <tbody>{Object.entries(columns).map(([key, label]) => <tr key={key}>
          <th>{label}</th>{needs.map(need => <td key={need.name}>{need[key]}</td>)}
        </tr>)}</tbody>
      </table>}
    </div>
    <div className="sheet-years">
      {sheetYears(roadmap.terms, records, currentTerm).map(({ year, terms }) => <div className="sheet-year" key={year}>
        {terms.map(term => <div className={'sheet-term' + (term.current ? ' current' : '')} key={term.key}>
          <h2>{term.name}{term.current && ' (현재)'}{term.credits > 0 && <span>{term.credits}학점</span>}</h2>
          {term.items.length ? <ul>{term.items.map(item => <li key={item.id} className={item.course ? undefined : 'activity'}>
            <span>{item.title}</span><span>{grades && item.grade && <b>{item.grade}</b>}{item.note}</span>
          </li>)}</ul> : <p className="sheet-none">-</p>}
        </div>)}
      </div>)}
    </div>
    {goals.length > 0 && <div className="sheet-goals">{goals.map(({ year, titles }) => <div key={year}>
      <h2>졸업 후 {year}년차</h2>
      {titles.length ? titles.map((title, i) => <p key={i}>{title}</p>) : <p className="sheet-none">-</p>}
    </div>)}</div>}
    <p className="sheet-foot">Pathfolio, {new Date().toLocaleDateString('ko-KR')} 기준. 최종 졸업 판정은 학사팀 기준을 따릅니다.</p>
  </div>;
}

// 한 장에 모두 들어갈 때까지 글자를 줄임. 제목과 졸업 요건의 글자는 그대로 둠
function fit(node) {
  for (let size = 15; size >= 7; size -= .5) {
    node.style.fontSize = size + 'px';
    if (node.scrollHeight <= node.clientHeight) return;
  }
}

// 저장 및 인쇄 창. 미리보기와 같은 모양으로 저장하고 인쇄
export default function RoadmapSheet({ roadmap, profile, currentTerm, token, onUnauthenticated, onClose }) {
  const sheet = useRef(null);
  const [named, setNamed] = useState(true);
  const [grades, setGrades] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { id } = roadmap;
  // 졸업생은 적용할 졸업 기준이 없어 요건 요약 없이 표시
  const { data, error: failed, reload } = useHome(useCallback(async () => {
    const auth = { token, onUnauthenticated };
    const [academic, requirements] = await Promise.all([
      getAcademicRecords(token, onUnauthenticated),
      profile.role === 'ALUMNI' ? null : new Promise((done, fail) => {
        loadSimulation(id, auth, new AbortController().signal, value => (value.error ? fail(value.error) : done(value.data)));
      }),
    ]);
    return { records: academic.items, requirements };
  }, [id, profile.role, token, onUnauthenticated]));

  useLayoutEffect(() => { if (sheet.current) fit(sheet.current); }, [data, named, grades, roadmap]);

  const person = [profile.displayName, profile.department?.name,
    profile.admissionYear && String(profile.admissionYear).slice(-2) + '학번'].filter(Boolean).join(', ');
  const graded = data?.records.some(record => record.gradeLetter);

  async function save() {
    setBusy(true);
    setError('');
    try {
      const url = URL.createObjectURL(await sheetImage(sheet.current));
      const link = document.createElement('a');
      link.href = url;
      link.download = roadmap.title + '.png';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('이 브라우저에서는 이미지를 만들지 못했어요. 인쇄에서 PDF로 저장해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  // 메뉴와 창이 함께 인쇄되지 않도록 한 장만 든 빈 문서를 인쇄
  function print() {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = '인쇄';
    frame.srcdoc = `<!doctype html><style>@page { size: A4 landscape; margin: 0 } body { margin: 0 }</style>${sheet.current.outerHTML}`;
    frame.onload = () => {
      frame.contentWindow.onafterprint = () => frame.remove();
      frame.contentWindow.print();
    };
    document.body.append(frame);
  }

  return <SharingDialog className="sheet-dialog" busy={busy} onClose={onClose}>
    <div className="split">
      <h2 id="sharing-title">저장 및 인쇄</h2>
      {data && <div className="actions">
        <label><input type="checkbox" checked={named} onChange={e => setNamed(e.target.checked)} /> 이름과 학번</label>
        {graded && <label><input type="checkbox" checked={grades} onChange={e => setGrades(e.target.checked)} /> 성적</label>}
      </div>}
    </div>
    {failed ? <p role="alert">{failed.message} <button type="button" className="button secondary" onClick={reload}>다시 시도</button></p>
      : !data ? <p role="status">불러오는 중…</p>
      : <div className="sheet-preview" role="region" aria-label="미리보기" tabIndex={0}>
        <Sheet ref={sheet} roadmap={roadmap} person={named && person} grades={grades} currentTerm={currentTerm} {...data} />
      </div>}
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <button type="button" className="button secondary" disabled={busy} onClick={onClose}>닫기</button>
      <button type="button" className="button secondary" disabled={busy || !data} onClick={print}>인쇄</button>
      <button type="button" className="button" disabled={busy || !data} onClick={save}>{busy ? '저장 중…' : '이미지 저장'}</button>
    </div>
  </SharingDialog>;
}
