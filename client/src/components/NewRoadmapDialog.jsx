import React, { useCallback, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { getTracks } from '../api.js';
import { createErrorText, createFromTracks, firstTrackOptions, lastTracks, startTracks, startWithTrack } from '../newRoadmap.js';
import { useHome } from './HomeCard.jsx';
import SharingDialog from './SharingDialog.jsx';
import Tip from './Tip.jsx';

// 단과대학별로 묶은 트랙 선택지. other: 다른 칸에서 고른 트랙
function TrackOptions({ tracks, other }) {
  const colleges = [...new Set(tracks.map(track => track.department.collegeName))];
  return <>
    <option value="">트랙 선택</option>
    {colleges.map(name => <optgroup key={name} label={name}>
      {tracks.filter(track => track.department.collegeName === name)
        .map(track => <option key={track.id} value={track.id} disabled={track.id === other}>{track.name}</option>)}
    </optgroup>)}
  </>;
}

// 새 로드맵 만들기 창. 두 트랙을 고르면 바로 만들고 편집 화면으로 이동. trackId: 미리 고를 트랙
function Dialog({ profile, trackId, token, onUnauthenticated, onClose }) {
  const { data: tracks, error: loadError, reload } = useHome(useCallback(
    () => getTracks(token, onUnauthenticated).then(body => body.items), [token, onUnauthenticated]));
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const navigate = useNavigate();
  const [first, second] = chosen ?? (!tracks ? ['', '']
    : trackId ? startWithTrack(tracks, profile, trackId) : startTracks(tracks, profile, lastTracks(profile.id)));
  const firsts = tracks ? firstTrackOptions(tracks, profile.department) : [];

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const find = id => tracks.find(track => track.id === id);
      const id = await createFromTracks({ token, onUnauthenticated }, find(first), find(second));
      // 편집 화면에서 뒤로 가면 창이 다시 열리지 않도록 창 주소를 대체
      navigate('/roadmaps/' + id + '/edit', { replace: true });
    } catch (e) {
      lock.current = false;
      setBusy(false);
      if (e.status !== 401) setError(createErrorText(e));
    }
  }

  return <SharingDialog busy={busy} onClose={onClose}>
    <h2 id="sharing-title">새 로드맵 만들기</h2>
    {loadError ? <p role="alert">{loadError.message}</p> : !tracks ? <p role="status">불러오는 중이에요.</p> : null}
    <form onSubmit={submit}>
      {tracks && <>
        <div className="field">
          {firsts.length < tracks.length
            ? <Tip text="입학한 단과대학의 트랙만 고를 수 있어요.">1트랙</Tip> : <span>1트랙</span>}
          <select aria-label="1트랙" required autoFocus disabled={busy} value={first} onChange={e => setChosen([e.target.value, second])}>
            <TrackOptions tracks={firsts} other={second} />
          </select>
        </div>
        <label className="field">2트랙
          <select required disabled={busy} value={second} onChange={e => setChosen([first, e.target.value])}>
            <TrackOptions tracks={tracks} other={first} />
          </select>
        </label>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>취소</button>
        {loadError ? <button type="button" className="button" onClick={reload}>다시 시도</button>
          : <button className="button" disabled={busy || !tracks}>{busy ? '만드는 중…' : '만들기'}</button>}
      </div>
    </form>
  </SharingDialog>;
}

// 주소에 ?new=1이 있는 동안 지금 화면 위에 표시. 닫으면 주소만 되돌려 보던 화면 유지
export default function NewRoadmapDialog(props) {
  const [params, setParams] = useSearchParams();
  return params.has('new') && <Dialog {...props} onClose={() => setParams({}, { replace: true })} />;
}
