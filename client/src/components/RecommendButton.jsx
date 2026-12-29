import React, { useState } from 'react';
import { apiRequest } from '../api.js';
import { sharingError } from '../sharing.js';
import SharingDialog from './SharingDialog.jsx';
import Tip from './Tip.jsx';

export const isOpen = map => ['PUBLIC', 'ANONYMOUS'].includes(map.visibility);

// 관리자의 추천 지정, 수정 버튼과 창. 목록, 내용 보기, 편집 화면에서 같이 사용
// 관리자 로드맵(isMine)은 추천하면 전체 공개, 해제하면 비공개. 학생 로드맵의 공개 범위는 그대로
export default function RecommendButton({ map, auth, saved, primary }) {
  const [editing, setEditing] = useState(false);
  const label = map.isRecommended ? '추천 수정' : '추천 지정';
  return <>
    <Tip text={map.isRecommended ? '추천 이유를 고치거나 추천을 해제합니다.'
      : (map.isMine ? '모든 학생에게 전체 공개하고, ' : '') + '학생의 공개 로드맵 목록 맨 앞에 표시합니다.'}>
      <button type="button" className={'button' + (primary && !map.isRecommended ? '' : ' secondary')} aria-label={map.title + ' ' + label}
        disabled={!isOpen(map) && !map.isRecommended && !map.isMine} onClick={() => setEditing(true)}>{label}</button>
    </Tip>
    {editing && <RecommendDialog map={map} auth={auth} close={() => setEditing(false)} saved={result => {
      setEditing(false);
      saved(result, `'${map.title}'` + (result.isRecommended
        ? (map.isMine && !isOpen(map) ? '을(를) 전체 공개하고' : '을(를)') + ' 추천 로드맵으로 저장했습니다.'
        : '의 추천을 해제했습니다.' + (map.isMine ? ' 이제 학생에게 보이지 않습니다.' : '')));
    }} />}
  </>;
}

function RecommendDialog({ map, auth, saved, close }) {
  const [note, setNote] = useState(map.recommendationNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(isRecommended) {
    setBusy(true);
    setError('');
    try {
      saved(await apiRequest('/admin/roadmaps/' + map.id, { ...auth, method: 'PATCH',
        body: JSON.stringify({ isRecommended, recommendationNote: isRecommended ? note : null }) }));
    } catch (e) {
      setError(sharingError(e));
      setBusy(false);
    }
  }

  return <SharingDialog busy={busy} onClose={close}>
    <h2 id="sharing-title">{map.isRecommended ? '추천 수정' : '추천 지정'}</h2>
    <form onSubmit={e => { e.preventDefault(); save(true); }}>
      <strong>{map.title}</strong>
      <label className="field">추천 이유 (선택)
        <textarea rows={4} maxLength={1000} autoFocus disabled={busy} value={note} onChange={e => setNote(e.target.value)} />
        <small>학생에게 그대로 보입니다. {note.length} / 1000</small>
      </label>
      {map.isMine && <p className="callout">{map.isRecommended ? '추천을 해제하면 학생에게 보이지 않습니다.' : '저장하면 모든 학생에게 전체 공개됩니다.'}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        {map.isRecommended && <button type="button" className="button secondary unrecommend" disabled={busy} onClick={() => save(false)}>추천 해제</button>}
        <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>
        <button type="submit" className="button" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </form>
  </SharingDialog>;
}
