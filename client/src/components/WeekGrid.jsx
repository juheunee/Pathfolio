import React, { useLayoutEffect, useRef, useState } from 'react';
import { clock, days, lanes, range, windowRule } from '../timetable.js';

function Lesson({ block, close }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { item, owner } = block;
  return <dialog ref={ref} className="tt-detail" aria-labelledby="lesson-title" onCancel={close}>
    <span>{owner} 수업 · {item.courseCode} · {item.sectionNo}분반</span>
    <h2 id="lesson-title">{item.courseName}</h2>
    {item.times.map((time, i) => time && <p key={i}>{days[time.dayOfWeek - 1]}요일　{time.startTime}–{time.endTime}</p>)}
    <button className="button" onClick={close}>닫기</button>
  </dialog>;
}

function Day({ day, blocks, gaps, selected, start, inspect }) {
  const position = slot => ({
    top: (slot.start - start) + 'px',
    height: (slot.end - slot.start) + 'px',
  });
  return <div className="tt-day" data-day={day}>
    {gaps.filter(g => g.day === day).map(g => <div key={g.start} data-start={g.start} aria-hidden="true"
      className={'tt-gap' + (selected === g ? ' chosen' : '')} style={position(g)}>
      {selected === g && <span>{range(g)}</span>}
    </div>)}
    {lanes(blocks.filter(b => b.day === day)).map((b, i) => {
      const { item, owner } = b;
      const label = owner + ' · ' + item.courseName + ' ' + item.sectionNo + '분반 · ' + days[day - 1] + ' ' + range(b);
      const kind = owner === '함께' ? 'together' : owner === '나' ? 'mine' : 'peer';
      return <button key={i} className={'tt-class ' + kind + (b.columns > 1 ? ' narrow' : '')}
        aria-label={label} title={label} aria-haspopup="dialog" onClick={() => inspect(b)}
        style={{ ...position(b), left: b.column * 100 / b.columns + '%', width: 100 / b.columns + '%' }}>
        <strong>{owner} · {item.courseName}</strong>
        <small>{clock(b.start)}<wbr />–{clock(b.end)}</small>
        {b.end - b.start >= 70 && b.columns === 1 && <small>{item.sectionNo}분반</small>}
      </button>;
    })}
  </div>;
}

export default function WeekGrid({ groups, gaps, selected }) {
  const [detail, setDetail] = useState(null);
  const blocks = groups.flatMap(g => g.blocks);
  const first = Math.floor(Math.min(windowRule.start, ...blocks.map(b => b.start)) / 60);
  const last = Math.ceil(Math.max(windowRule.end, ...blocks.map(b => b.end)) / 60);
  const columns = [...windowRule.weekdays, ...[6, 7].filter(d => blocks.some(b => b.day === d))];
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  return <>
    <div className="tt-scroll" role="region" tabIndex={0} aria-label="주간 시간표, 가로 스크롤 가능">
      <div className="tt-grids" style={{ '--days': columns.length, '--groups': groups.length }}>
        {groups.map(group => <section key={group.title} className="tt-grid" aria-label={group.title}>
          {groups.length > 1 && <h3>{group.title}</h3>}
          <div className="tt-line tt-labels"><span>시간</span>{columns.map(d => <span key={d}>{days[d - 1]}</span>)}</div>
          <div className="tt-line">
            <div className="tt-axis">{hours.map(h => <span key={h}>{clock(h * 60)}</span>)}</div>
            {columns.map(day => <Day key={day} day={day} blocks={group.blocks} gaps={gaps}
              selected={selected} start={first * 60} inspect={setDetail} />)}
          </div>
        </section>)}
      </div>
    </div>
    {detail && <Lesson block={detail} close={() => setDetail(null)} />}
  </>;
}
