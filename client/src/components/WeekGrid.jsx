import React, { useLayoutEffect, useRef, useState } from 'react';
import { clock, days, lanes, lessonInfo, range, windowRule } from '../timetable.js';

const ownerText = {
  나: '내 수업',
  친구: '친구 수업',
  함께: '함께 듣는 수업 (같은 분반)',
};

function Lesson({ block, close }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { item, owner } = block;
  const { text } = lessonInfo(item);
  const kind = owner === '함께' ? 'together' : owner === '나' ? 'mine' : 'peer';
  return <dialog ref={ref} className="tt-detail" aria-labelledby="lesson-title" onCancel={close}>
    <div className="tt-detail-meta">
      <span className={'tt-owner-badge ' + kind}>{ownerText[owner] ?? owner + ' 수업'}</span>
      {text && <span className="tt-detail-code">{text}</span>}
    </div>
    <h2 id="lesson-title">{item.courseName}</h2>
    {owner === '함께' && <p className="tt-detail-note">두 사람 모두 같은 분반으로 수강 중인 수업이에요.</p>}
    <ul className="tt-detail-times">
      {item.times.map((time, i) => time && <li key={i}>
        <strong>{days[time.dayOfWeek - 1]}요일</strong>
        <span>{time.startTime}–{time.endTime}</span>
      </li>)}
    </ul>
    <div className="friend-actions friend-dialog-actions">
      <button type="button" className="button" onClick={close}>닫기</button>
    </div>
  </dialog>;
}

function Day({ day, blocks, gaps, selected, start, inspect, showOwner }) {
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
      const overlap = b.columns > 1;
      const { code, sections, text } = lessonInfo(item);
      const label = (ownerText[owner] ?? owner) + ' · ' + item.courseName + (text ? ' · ' + text : '') + ' · ' +
        days[day - 1] + ' ' + range(b) + (overlap ? ' · 동시간대 겹침' : '');
      const kind = owner === '함께' ? 'together' : owner === '나' ? 'mine' : 'peer';
      const durationMin = b.end - b.start;
      const short = durationMin < 65;
      return <button key={i} type="button"
        className={'tt-class ' + kind + (overlap ? ' narrow overlap' : '') + (short ? ' short' : '')}
        data-overlap={overlap ? 'true' : undefined}
        aria-label={label} title={label} aria-haspopup="dialog" onClick={() => inspect(b)}
        style={{
          ...position(b),
          left: `calc(${b.column * 100 / b.columns}% + 1px)`,
          width: `calc(${100 / b.columns}% - 2px)`,
        }}>
        <span className="tt-class-top">
          {showOwner && <span className="tt-owner">{owner}</span>}
          <strong className="tt-course-name">{item.courseName}</strong>
        </span>
        {text && <small className="tt-sec">
          {code && <span>{code}</span>}
          {sections && <b>{sections}</b>}
        </small>}
        <small className="tt-time">{clock(b.start)}–{clock(b.end)}</small>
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
    <div className="tt-scroll-wrap">
      <p className="tt-scroll-hint" aria-hidden="true">좌우로 밀어 전체 요일을 확인하세요 ↔</p>
      <div className="tt-scroll" role="region" tabIndex={0} aria-label="주간 시간표, 가로 스크롤 가능">
        <div className="tt-grids" style={{ '--days': columns.length, '--groups': groups.length }}>
          {groups.map(group => <section key={group.key ?? group.title}
            className={'tt-grid' + (group.key ? ' is-' + group.key : '')} aria-label={group.title}>
            {groups.length > 1 && <h3 className="tt-grid-head">
              <span>{group.title}</span>
              {group.count != null && <small>{group.count}과목</small>}
            </h3>}
            <div className="tt-line tt-labels"><span>시간</span>{columns.map(d => <span key={d}>{days[d - 1]}</span>)}</div>
            <div className="tt-line">
              <div className="tt-axis">{hours.map(h => <span key={h}>{clock(h * 60)}</span>)}</div>
              {columns.map(day => <Day key={day} day={day} blocks={group.blocks} gaps={gaps}
                selected={selected} start={first * 60} inspect={setDetail} showOwner={group.key === 'overlay'} />)}
            </div>
          </section>)}
        </div>
      </div>
    </div>
    {detail && <Lesson block={detail} close={() => setDetail(null)} />}
  </>;
}
