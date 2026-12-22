import React from 'react';
import { isRoadmapId } from '../api.js';
import { byCareerYear, careerYears, goalKinds } from '../roadmapPlans.js';

export default function CareerTimeline({ goals, open }) {
  return <section className="panel career" aria-labelledby="career-heading">
    <h2 id="career-heading">졸업 후 마일스톤</h2>
    <ol className="career-years">
      {careerYears.map(year => {
        const entries = byCareerYear(goals, year);
        return <li key={year}>
          <div className="split">
            <h3>졸업 후 {year}년차</h3>
            {open && <button type="button" className="plan-action" aria-label={year + '년차 목표 추가'}
              onClick={() => open({ year })}>+ 목표 추가</button>}
          </div>
          {entries.length ? entries.map(goal => {
            const content = <>
              <span className="badge">{goalKinds[goal.kind] ?? '유형 확인 필요'}</span>
              <strong>{goal.title}</strong>
              {goal.memo && <span className="goal-memo">{goal.memo}</span>}
            </>;
            return open ? <button key={goal.id} type="button" className="career-goal" disabled={!isRoadmapId(goal.id)}
              aria-haspopup="dialog" onClick={() => open({ year, goal })}>{content}</button>
              : <div key={goal.id} className="career-goal">{content}</div>;
          }) : <p>등록된 목표가 없습니다.</p>}
        </li>;
      })}
    </ol>
  </section>;
}
