import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { apiRequest, createRoadmap } from '../api.js';
import { listQuery, publicFilters } from '../publicRoadmaps.js';
import { sharingError } from '../sharing.js';
import PageTitle from '../components/PageTitle.jsx';
import RoadmapActions from '../components/RoadmapActions.jsx';
import SharingDialog from '../components/SharingDialog.jsx';
import SharedRoadmap, { MapInfo } from './SharedRoadmap.jsx';
import { Filters, useOptions } from './PublicRoadmaps.jsx';
import './publicRoadmaps.css';

const base = '/admin/roadmaps';

// S-19 추천 로드맵 관리: 관리자 작성 로드맵과 공개 로드맵 목록, 새 로드맵 작성, 추천 지정과 해제
export default function AdminRoadmaps({ token, onUnauthenticated }) {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const filters = publicFilters(params);
  const query = filters.toString();
  const auth = { token, onUnauthenticated };

  if (id) return <SharedRoadmap key={id} id={id} auth={auth} canImport={false}
    back={base + (query ? '?' + query : '')} backLabel="추천 로드맵 관리" />;

  function change(name, value) {
    const next = name ? filters : new URLSearchParams();
    if (value) next.set(name, value);
    else if (name) next.delete(name);
    setParams(next);
  }

  return <div className="public-explore">
    <PageTitle title="추천 로드맵 관리">
      <button type="button" className="button" onClick={() => setCreating(true)}>새 로드맵 작성</button>
    </PageTitle>
    <p>직접 작성한 로드맵과 학생, 졸업생의 공개 로드맵을 추천으로 지정하면 공개 로드맵 목록의 추천순에서 맨 앞에 표시됩니다.</p>
    <Filters {...{ filters, change, auth }} />
    <AdminList key={query} {...{ query, auth }} />
    {creating && <CreateDialog auth={auth} close={() => setCreating(false)} />}
  </div>;
}

function AdminList({ query, auth }) {
  const { token, onUnauthenticated } = auth;
  const [page, setPage] = useState({ items: [], next: null });
  const [request, setRequest] = useState({ cursor: null });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest(base + '?' + listQuery(new URLSearchParams(query), request.cursor, 'RECENT'), { token, onUnauthenticated, signal }).then(data => {
      if (signal.aborted) return;
      if (!Array.isArray(data?.items)) throw new Error('로드맵 목록 응답 형식을 확인해야 합니다.');
      setPage(prev => ({ items: request.cursor ? [...prev.items, ...data.items] : data.items, next: data.nextCursor }));
      setRequest(null);
    }).catch(e => {
      if (signal.aborted || e.status === 401) return;
      setError(e.message);
    });
    return () => controller.abort();
  }, [request, query, token, onUnauthenticated]);

  function saved(map) {
    setPage(prev => ({ ...prev, items: prev.items.map(item => item.id === map.id ? map : item) }));
    setNotice(map.isRecommended ? `'${map.title}'을(를) 추천 로드맵으로 저장했습니다.` : `'${map.title}'의 추천을 해제했습니다.`);
    setSelected(null);
  }

  return <>
    {notice && <p role="status" className="callout">{notice}</p>}
    <ul className="public-grid">
      {page.items.map(map => {
        const open = ['PUBLIC', 'ANONYMOUS'].includes(map.visibility);
        return <li className="panel" key={map.id}>
          <MapInfo map={map} />
          {map.isRecommended && map.recommendationNote && <p className="callout">추천 이유 · {map.recommendationNote}</p>}
          {!open && <small>{map.isRecommended ? '공개 범위가 바뀌어 추천 목록에 보이지 않습니다.' : '전체 공개 또는 익명 공개로 바꾸면 추천할 수 있습니다.'}</small>}
          <div className="actions">
            {map.isMine ? <Link className="button secondary" to={'/roadmaps/' + map.id + '/edit'} aria-label={map.title + ' 편집'}>편집</Link>
              : <Link className="button secondary" to={base + '/' + map.id + (query ? '?' + query : '')} aria-label={map.title + ' 내용 보기'}>내용 보기</Link>}
            <button type="button" className="button" disabled={!open && !map.isRecommended} aria-label={map.title + (map.isRecommended ? ' 추천 수정' : ' 추천 지정')}
              onClick={() => setSelected(map)}>{map.isRecommended ? '추천 수정' : '추천 지정'}</button>
          </div>
          {map.isMine && <RoadmapActions roadmap={map} representable={false} auth={auth}
            done={message => { setNotice(message); setRequest({ cursor: null }); }} />}
        </li>;
      })}
    </ul>
    <div className="public-footer">
      {error ? <p role="alert">{error} <button type="button" className="button secondary"
        onClick={() => { setError(''); setRequest({ ...request }); }}>다시 시도</button></p>
        : request ? <p role="status">로드맵을 불러오는 중입니다.</p>
        : !page.items.length ? <section className="panel"><h2>조건에 맞는 로드맵이 없습니다.</h2></section>
        : page.next && <button type="button" className="button secondary" onClick={() => setRequest({ cursor: page.next })}>더 보기</button>}
    </div>
    {selected && <RecommendDialog map={selected} auth={auth} saved={saved} close={() => setSelected(null)} />}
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
      saved(await apiRequest(base + '/' + map.id, { ...auth, method: 'PATCH',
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
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        {map.isRecommended && <button type="button" className="button secondary danger" disabled={busy} onClick={() => save(false)}>추천 해제</button>}
        <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>
        <button type="submit" className="button" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </form>
  </SharingDialog>;
}

function CreateDialog({ auth, close }) {
  const { tracks, jobs, notice } = useOptions(auth);
  const [form, setForm] = useState({ title: '', primaryTrackId: '', secondaryTrackId: '', jobId: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const set = key => event => setForm({ ...form, [key]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { id } = await createRoadmap(auth.token, { ...form, jobId: form.jobId || null }, auth.onUnauthenticated);
      navigate('/roadmaps/' + id + '/edit');
    } catch (e) {
      setError(sharingError(e));
      setBusy(false);
    }
  }

  const track = (key, label, other) => <label className="field">{label}
    <select required disabled={busy} value={form[key]} onChange={set(key)}>
      <option value="">트랙 선택</option>
      {tracks.map(t => <option key={t.id} value={t.id} disabled={t.id === form[other]}>{t.name}</option>)}
    </select>
  </label>;

  return <SharingDialog busy={busy} onClose={close}>
    <h2 id="sharing-title">새 로드맵 작성</h2>
    <form onSubmit={submit}>
      <label className="field">로드맵 이름
        <input type="text" required maxLength={100} autoFocus disabled={busy} value={form.title} onChange={set('title')} />
      </label>
      {track('primaryTrackId', '제1트랙', 'secondaryTrackId')}
      {track('secondaryTrackId', '제2트랙', 'primaryTrackId')}
      <label className="field">희망 직무 (선택)
        <select disabled={busy} value={form.jobId} onChange={set('jobId')}>
          <option value="">선택 안 함</option>
          {jobs.map(j => <option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
      </label>
      {notice}
      {error && <p role="alert">{error}</p>}
      <p className="callout">만든 뒤 편집 화면에서 과목과 활동을 추가하고, 전체 공개 또는 익명 공개로 바꾸면 추천할 수 있습니다.</p>
      <div className="actions">
        <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>
        <button type="submit" className="button" disabled={busy}>{busy ? '만드는 중…' : '만들기'}</button>
      </div>
    </form>
  </SharingDialog>;
}
