import React, { useRef, useState } from 'react';
import { deleteRoadmap, renameRoadmap, setRepresentative } from '../api.js';
import SharingDialog from './SharingDialog.jsx';

// 로드맵 카드별 관리 버튼: 대표 설정, 이름 변경, 삭제. 관리자 화면은 대표 로드맵을 쓰지 않아 representable 을 false 로 전달
export default function RoadmapActions({ roadmap, others, representable = true, auth, done }) {
  const [mode, setMode] = useState(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const renamed = title.trim();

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
      run(() => deleteRoadmap(auth, roadmap.id), `'${roadmap.title}' 로드맵을 삭제했습니다.`
        + (roadmap.isRepresentative && others ? ' 대표 로드맵이 없으니 다른 로드맵을 대표로 설정해 주세요.' : ''));
    } else if (renamed && renamed !== roadmap.title) {
      run(() => renameRoadmap(auth, roadmap.id, renamed), `로드맵 이름을 '${renamed}'(으)로 변경했습니다.`);
    }
  }

  return <>
    <div className="actions" role="group" aria-label={roadmap.title + ' 관리'}>
      {representable && !roadmap.isRepresentative && <button type="button" className="button secondary" disabled={busy}
        onClick={() => run(() => setRepresentative(auth, roadmap.id), `'${roadmap.title}'을(를) 대표 로드맵으로 설정했습니다.`)}>
        대표로 설정</button>}
      <button type="button" className="button secondary" disabled={busy} onClick={() => open('rename')}>이름 변경</button>
      <button type="button" className="button secondary" disabled={busy} onClick={() => open('delete')}>삭제</button>
    </div>
    {error && !mode && <p role="alert" className="form-error">{error}</p>}
    {mode && <SharingDialog busy={busy} onClose={() => setMode(null)}>
      <h2 id="sharing-title">{mode === 'delete' ? '로드맵 삭제' : '로드맵 이름 변경'}</h2>
      <form onSubmit={submit}>
        {mode === 'delete' ? <>
          <strong>{roadmap.title}</strong>
          <p>학기별 계획과 졸업 후 목표도 함께 삭제되며 복구할 수 없습니다.</p>
          {roadmap.isRepresentative && <p className="callout">대표 로드맵입니다. 삭제하면 대표 로드맵이 없는 상태가 됩니다.</p>}
        </> : <label className="field">로드맵 이름
          <input type="text" required maxLength={100} autoFocus disabled={busy} value={title}
            onChange={e => setTitle(e.target.value)} />
          <small>{title.length} / 100</small>
        </label>}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setMode(null)}>취소</button>
          <button type="submit" className={'button' + (mode === 'delete' ? ' danger' : '')}
            disabled={busy || (mode === 'rename' && (!renamed || renamed === roadmap.title))}>
            {busy ? '처리 중…' : mode === 'delete' ? '삭제 확정' : '저장'}</button>
        </div>
      </form>
    </SharingDialog>}
  </>;
}
