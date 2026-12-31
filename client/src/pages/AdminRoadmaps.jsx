import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { apiRequest, createRoadmap } from '../api.js';
import { authorTypes, listQuery, publicFilters, visibilityLabels } from '../publicRoadmaps.js';
import { sharingError } from '../sharing.js';
import PageTitle from '../components/PageTitle.jsx';
import RecommendButton, { isOpen } from '../components/RecommendButton.jsx';
import RoadmapActions from '../components/RoadmapActions.jsx';
import SharingDialog from '../components/SharingDialog.jsx';
import Tip from '../components/Tip.jsx';
import SharedRoadmap from './SharedRoadmap.jsx';
import { Filters, useOptions } from './PublicRoadmaps.jsx';
import './publicRoadmaps.css';
import './adminRoadmaps.css';

const base = '/admin/roadmaps';

// S-19 추천 로드맵 관리: 관리자 작성 로드맵과 공개 로드맵 목록, 새 로드맵 작성, 추천 지정과 해제
export default function AdminRoadmaps({ token, onUnauthenticated }) {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const filters = publicFilters(params);
  const query = filters.toString();
  const auth = { token, onUnauthenticated };

  if (id) return <SharedRoadmap key={id} id={id} auth={auth} canImport={false} admin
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

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest(base + '?' + listQuery(new URLSearchParams(query), request.cursor, 'RECENT'), { token, onUnauthenticated, signal }).then(data => {
      if (signal.aborted) return;
      if (!Array.isArray(data?.items)) throw new Error('로드맵 목록 응답 형식을 확인해야 합니다.');
      setPage(prev => ({ items: request.cursor ? [...prev.items, ...data.items] : data.items, next: data.nextCursor, total: data.totalCount }));
      setRequest(null);
    }).catch(e => {
      if (signal.aborted || e.status === 401) return;
      setError(e.message);
    });
    return () => controller.abort();
  }, [request, query, token, onUnauthenticated]);

  // 추천만 보는 중에 해제하면 조건에서 빠지므로 목록과 개수를 다시 조회
  function saved(map, message) {
    if (!map.isRecommended && new URLSearchParams(query).has('recommended')) setRequest({ cursor: null });
    else setPage(prev => ({ ...prev, items: prev.items.map(item => item.id === map.id ? map : item) }));
    setNotice(message);
  }

  return <>
    {notice && <p role="status" className="callout">{notice}</p>}
    {page.items.length > 0 && <section className="panel">
      {page.total != null && <h2>로드맵 {page.total}개</h2>}
      <div className="table-scroll"><table className="admin-maps">
      <thead><tr><th scope="col">로드맵</th><th scope="col">희망 직무</th><th scope="col">작성자</th><th scope="col"><Tip text="익명 공개는 작성자의 이름과 이메일을 숨깁니다. '-'는 학생에게 보이지 않는 로드맵입니다.">공개 범위</Tip></th>
        <th scope="col" className="wide"><Tip text="학생이 로드맵 전체나 카드를 자기 로드맵으로 복사한 횟수입니다.">가져오기</Tip></th><th scope="col" className="wide">수정일</th><th scope="col">관리</th></tr></thead>
      <tbody>{page.items.map(map => {
        const open = isOpen(map);
        return <tr key={map.id}>
          <td>
            <div><Link to={map.isMine ? '/roadmaps/' + map.id + '/edit' : base + '/' + map.id + (query ? '?' + query : '')}>{map.title}</Link>
              {map.isRecommended && <span className="badge">추천</span>}</div>
            <small>{[map.primaryTrack, map.secondaryTrack].filter(Boolean).map(track => track.name).join(' / ')}</small>
            {!open && map.isRecommended && <small>공개 범위가 바뀌어 추천 목록에 보이지 않습니다.</small>}
          </td>
          <td>{map.job?.name ?? '-'}</td>
          <td>{authorTypes[map.author?.type] ?? '-'}{map.author?.type !== 'ADMIN' && map.author?.displayName && <small>{map.author.displayName}</small>}</td>
          <td>{map.isMine && !open ? '-' : visibilityLabels[map.visibility]}</td>
          <td className="wide">{map.importCount}회</td>
          <td className="wide">{new Date(map.updatedAt).toLocaleDateString('ko-KR')}</td>
          <td><div className="manage">
            <RecommendButton map={map} auth={auth} saved={saved} />
            {map.isMine && <RoadmapActions admin roadmap={map} auth={auth}
              done={message => { setNotice(message); setRequest({ cursor: null }); }} />}
          </div></td>
        </tr>;
      })}</tbody>
    </table></div></section>}
    <div className="public-footer">
      {error ? <p role="alert">{error} <button type="button" className="button secondary"
        onClick={() => { setError(''); setRequest({ ...request }); }}>다시 시도</button></p>
        : request ? <p role="status">로드맵을 불러오는 중입니다.</p>
        : !page.items.length ? <section className="panel"><h2>조건에 맞는 로드맵이 없습니다.</h2></section>
        : page.next && <button type="button" className="button secondary" onClick={() => setRequest({ cursor: page.next })}>더 보기</button>}
    </div>
  </>;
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
      {track('primaryTrackId', '1트랙', 'secondaryTrackId')}
      {track('secondaryTrackId', '2트랙', 'primaryTrackId')}
      <label className="field">희망 직무 (선택)
        <select disabled={busy} value={form.jobId} onChange={set('jobId')}>
          <option value="">선택 안 함</option>
          {jobs.map(j => <option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
      </label>
      {notice}
      {error && <p role="alert">{error}</p>}
      <small>추천으로 지정하기 전에는 학생에게 보이지 않습니다.</small>
      <div className="actions">
        <button type="button" className="button secondary" disabled={busy} onClick={close}>취소</button>
        <button type="submit" className="button" disabled={busy}>{busy ? '만드는 중…' : '만들기'}</button>
      </div>
    </form>
  </SharingDialog>;
}
