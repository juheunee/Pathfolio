import React, { useId } from 'react';
import { CATEGORY_LABELS } from '../trackInfo.js';

// 두 트랙 모두에 인정되는 과목의 인정 트랙 선택. 고를 수 없는 과목(후보 없음)이면 표시하지 않음
export default function RecognizedTrackSelect({ tracks, value, disabled, onChange }) {
  const hint = useId();
  if (!tracks?.length) return null;
  return <div>
    <label className="field">인정 트랙
      <select value={value} disabled={disabled} aria-describedby={hint} onChange={e => onChange(e.target.value)}>
        <option value="">선택 안 함 (부족한 트랙에 자동 배정)</option>
        {tracks.map(t => <option key={t.id} value={t.id}>{t.name} · {CATEGORY_LABELS[t.category] ?? t.category}</option>)}
      </select>
    </label>
    <small id={hint}>두 트랙 모두에서 인정되는 과목입니다. 학점은 고른 트랙에만 계산됩니다.</small>
  </div>;
}
