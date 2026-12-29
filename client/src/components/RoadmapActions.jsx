import React, { useRef, useState } from 'react';
import { deleteRoadmap, renameRoadmap, setRepresentative } from '../api.js';
import Icon from './Icon.jsx';
import SharingDialog from './SharingDialog.jsx';
import Tip from './Tip.jsx';

// 로드맵별 관리 버튼: 대표 설정, 이름 변경, 삭제. admin 은 관리자 목록으로 대표 설정이 없고 관리자 화면의 말투 사용
export default function RoadmapActions({ roadmap, others, admin, auth, done }) {
  const [mode, setMode] = useState(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const renamed = title.trim();
  const ending = admin ? '습니다.' : '어요.';

  const open = next => { setTitle(roadmap.title); setError(''); setMode(next); };

  async function run(action, message) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      setMode(null);
      done(message);
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  function submit(event) {
    event.preventDefault();
    if (mode === 'delete') {
      run(() => deleteRoadmap(auth, roadmap.id), `'${roadmap.title}' 로드맵을 삭제했${ending}`
        + (roadmap.isRepresentative && others ? ' 다른 로드맵을 대표로 설정해 주세요.' : ''));
    } else if (renamed && renamed !== roadmap.title) {
      run(() => renameRoadmap(auth, roadmap.id, renamed), `로드맵 이름을 '${renamed}'(으)로 변경했${ending}`);
    }
  }

  return <>
    <div className="actions" role="group" aria-label={roadmap.title + ' 관리'}>
      {!admin && !roadmap.isRepresentative && <button type="button" className="button secondary" disabled={busy}
        onClick={() => run(() => setRepresentative(auth, roadmap.id), `'${roadmap.title}'을(를) 대표 로드맵으로 설정했어요.`)}>
        대표로 설정</button>}
      {[['rename', '이름 변경', 'pencil'], ['delete', '삭제', 'trash']].map(([key, label, icon]) => <Tip key={key} text={label}>
        <button type="button" className={'icon-button ' + key} aria-label={roadmap.title + ' ' + label}
          disabled={busy} onClick={() => open(key)}><Icon name={icon} /></button></Tip>)}
    </div>
    {error && !mode && <p role="alert" className="form-error">{error}</p>}
    {mode && <SharingDialog busy={busy} onClose={() => setMode(null)}>
      <h2 id="sharing-title">{mode === 'delete' ? '로드맵 삭제' : '로드맵 이름 변경'}</h2>
      <form onSubmit={submit}>
        {mode === 'delete' ? <>
          <strong>{roadmap.title}</strong>
          <p>학기별 계획과 졸업 후 목표도 함께 삭제되며 복구할 수 없{admin ? '습니다' : '어요'}.</p>
          {roadmap.isRepresentative && <p className="callout">대표 로드맵이에요. {others ? '삭제한 뒤 다른 로드맵을 대표로 설정해 주세요.' : '삭제하면 남은 로드맵이 없어요.'}</p>}
        </> : <label className="field">
          <input type="text" aria-label="로드맵 이름" required maxLength={100} autoFocus disabled={busy} value={title}
            onChange={e => setTitle(e.target.value)} />
          <small>{title.length} / 100</small>
        </label>}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setMode(null)}>취소</button>
          <button type="submit" className={'button' + (mode === 'delete' ? ' danger' : '')}
            disabled={busy || (mode === 'rename' && (!renamed || renamed === roadmap.title))}>
            {busy ? '처리 중…' : mode === 'delete' ? '삭제' : '저장'}</button>
        </div>
      </form>
    </SharingDialog>}
  </>;
}
