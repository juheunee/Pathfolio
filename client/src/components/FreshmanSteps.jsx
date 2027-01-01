import React from 'react';
import { Link } from 'react-router';
import './freshman-steps.css';
import { FRESHMAN_STEPS } from '../freshmanSteps.js';

// 아직 로드맵이 없는 신입생의 홈 첫 안내. 첫 단계(트랙 추천)만 파란 버튼
export default function FreshmanSteps() {
  return <ol className="freshman-steps" aria-label="첫 로드맵 만들기 순서">
    {FRESHMAN_STEPS.map((step, i) => <li key={step.to}>
      <Link to={step.to} className={i === 0 ? 'button' : 'button secondary'}>
        <span className="step-no" aria-hidden="true">{i + 1}</span>
        <span>{step.title}<small>{step.detail}</small></span>
      </Link>
    </li>)}
  </ol>;
}
