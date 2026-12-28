import React, { useRef, useState } from 'react';
import { getRoadmap } from '../api.js';
import { visibilityLabels } from '../publicRoadmaps.js';
import { saveVisibility, sharingError, visibilityBody } from '../sharing.js';
import SharingDialog from './SharingDialog.jsx';

const descriptions = {
  PRIVATE: '나만 볼 수 있습니다.',
  FRIENDS: '수락한 친구만 볼 수 있습니다. 친구를 삭제하면 이 로드맵을 볼 수 없습니다.',
  ANONYMOUS: '모든 로그인 사용자에게 이름과 이메일을 숨기고 공유합니다.',
  PUBLIC: '모든 로그인 사용자에게 아래에서 선택한 작성자 정보를 공개합니다.',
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
      setError(written ? '공개 설정은 저장됐지만 상세 조회에 실패했습니다.' : sharingError(e));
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
    {saved && !draft && <small role="status">공개 설정 저장 완료</small>}
    {draft && <SharingDialog busy={busy} onClose={close}>
      <h2 id="sharing-title">공개 범위 설정</h2>
      <strong>{roadmap.title}</strong>
      <fieldset disabled={busy || saved}>
        <legend>공개 대상</legend>
        {Object.entries(descriptions).map(([visibility, hint]) =>
          <label className="share-option" key={visibility}>
            <input type="radio" name="visibility" value={visibility} checked={visibility === draft.visibility}
              onChange={() => setDraft(visibilityBody({ visibility }))} />
            <span><b>{visibilityLabels[visibility]}</b><small>{hint}</small></span>
          </label>)}
      </fieldset>
      {draft.visibility === 'PUBLIC' && <fieldset disabled={busy || saved}>
        <legend>작성자 정보</legend>
        <div className="actions">{[['showName', '이름 공개'], ['showEmail', '이메일 공개']].map(([key, name]) =>
          <label key={key}><input type="checkbox" checked={draft[key]}
            onChange={e => setDraft({ ...draft, [key]: e.target.checked })} /> {name}</label>)}</div>
        {missing && <p role="alert">이름 또는 이메일을 하나 이상 선택해 주세요.</p>}
      </fieldset>}
      {draft.visibility !== 'PRIVATE' && <p className="callout">제목, 학기별 계획과 졸업 후 목표의 메모도 공유됩니다. 개인 정보가 들어 있는지 확인해 주세요.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy} className="button secondary" onClick={close}>{saved ? '닫기' : '취소'}</button>
        <button disabled={busy || missing} className="button" onClick={save}>{busy ? '처리 중…' : saved ? '다시 조회' : '공개 설정 저장'}</button>
      </div>
    </SharingDialog>}
  </>;
}
