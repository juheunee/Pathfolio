import React from 'react';
import { CATEGORY_LABELS } from '../trackInfo.js';
import Tip from './Tip.jsx';

// 두 트랙 모두에 인정되는 과목의 인정 트랙 선택. 고를 수 없는 과목(후보 없음)이면 표시하지 않음
export default function RecognizedTrackSelect({ tracks, value, disabled, onChange }) {
  if (!tracks?.length) return null;
  return <div className="field">
    <span><Tip text="두 트랙이 모두 인정하는 과목이에요. 학점은 고른 트랙에만 더해져요.">인정 트랙</Tip></span>
    <select value={value} disabled={disabled} aria-label="인정 트랙" onChange={e => onChange(e.target.value)}>
      <option value="">선택 안 함 (부족한 트랙에 자동 배정)</option>
      {tracks.map(t => <option key={t.id} value={t.id}>{t.name} / {CATEGORY_LABELS[t.category] ?? t.category}</option>)}
    </select>
  </div>;
}
