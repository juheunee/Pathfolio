import React, { useRef, useState } from 'react';
import { getRoadmap } from '../api.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import { saveVisibility, sharingError, visibilityBody } from '../sharing.js';
import SharingDialog from './SharingDialog.jsx';

const descriptions = {
  PRIVATE: '나만 볼 수 있어요.',
  FRIENDS: '내 친구만 볼 수 있어요.',
  ANONYMOUS: '모두 볼 수 있고, 내 이름과 이메일은 숨겨요.',
  PUBLIC: '모두 볼 수 있고, 내 이름이나 이메일도 보여요.',
};

export default function VisibilitySettings({ roadmap, auth, update }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const lock = useRef(false);
  const missing = draft?.visibility === 'PUBLIC' && !draft.showName && !draft.showEmail;

  function close() {
    setDraft(null);
  }

  async function save() {
    if (missing || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let written = saved;
    try {
      if (!written) {
        const result = await saveVisibility(auth, roadmap.id, draft);
        written = true;
        setSaved(true);
        update({ ...roadmap, ...result });
      }
      update(await getRoadmap(auth.token, roadmap.id, auth.onUnauthenticated));
      close();
    } catch (e) {
      setError(written ? '저장했지만 로드맵을 다시 불러오지 못했어요.' : sharingError(e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  return <>
    <span className="badge">{visibilityLabels[roadmap.visibility]}</span>
    {roadmap.copiedFromId && <span className="badge">가져온 복사본</span>}
    <button type="button" className="button secondary" onClick={() => {
      setDraft(visibilityBody(roadmap));
      setSaved(false);
      setError('');
    }}>공개 설정</button>
    <span className="sr-only" role="status">{saved && !draft && '공개 범위를 바꿨어요.'}</span>
    {draft && <SharingDialog busy={busy} onClose={close}>
      <h2 id="sharing-title">공개 설정</h2>
      <fieldset disabled={busy || saved} aria-label="공개 범위">
        {Object.entries(descriptions).map(([visibility, hint]) =>
          <label className="share-option" key={visibility}>
            <input type="radio" name="visibility" value={visibility} checked={visibility === draft.visibility}
              onChange={() => setDraft(visibilityBody({ visibility }))} />
            <span><b>{visibilityLabels[visibility]}</b><small>{hint}</small></span>
          </label>)}
      </fieldset>
      {draft.visibility === 'PUBLIC' && <fieldset disabled={busy || saved}>
        <legend>보여 줄 정보</legend>
        <div className="actions">{[['showName', '이름'], ['showEmail', '이메일']].map(([key, name]) =>
          <label key={key}><input type="checkbox" checked={draft[key]}
            onChange={e => setDraft({ ...draft, [key]: e.target.checked })} /> {name}</label>)}</div>
        {missing && <p role="alert">이름 또는 이메일을 하나 이상 선택해 주세요.</p>}
      </fieldset>}
      {draft.visibility !== 'PRIVATE' && <p className="callout">계획과 목표에 쓴 메모도 함께 보여요. 개인 정보가 없는지 확인해 주세요.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy} className="button secondary" onClick={close}>{saved ? '닫기' : '취소'}</button>
        <button disabled={busy || missing} className="button" onClick={save}>{busy ? '처리 중…' : saved ? '다시 시도' : '저장'}</button>
      </div>
    </SharingDialog>}
  </>;
}
