import React from 'react';
import { Link } from 'react-router';
import './freshman-steps.css';
import { FRESHMAN_STEPS } from '../freshmanSteps.js';

// 신입생 홈 첫 안내(UI 점검 3번). 첫 단계(트랙 추천)만 주요 버튼
export default function FreshmanSteps() {
  return <ol className="freshman-steps">
    {FRESHMAN_STEPS.map((step, i) => <li key={step.to}>
      <Link to={step.to} className={i === 0 ? 'button' : 'button secondary'}>
        <span className="step-no" aria-hidden="true">{i + 1}</span>{step.title} →
      </Link>
      <small>{step.detail}</small>
    </li>)}
  </ol>;
}
