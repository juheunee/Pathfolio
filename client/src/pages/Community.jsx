import React, { useEffect, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { categories, currentTrack, emptyFeed, feedParams, feedPath, lengthOf, posts, roadmapPath } from '../communityApi.js';
import { splitVisibleTags } from '../communityCourseTags.js';
import CommunityRoadmaps from '../components/CommunityRoadmaps.jsx';
import CommunityNotice from '../components/CommunityNotice.jsx';
import { Byline, Feedback, Tags, TrackOptions, useRead } from '../components/CommunityShared.jsx';
import CourseTagDialog from '../components/CourseTagDialog.jsx';
import CommunityPost from './CommunityPost.jsx';
import CommunityForm from './CommunityForm.jsx';
import NotFound from './NotFound.jsx';
import Friends from './Friends.jsx';
import FriendRoadmaps from './FriendRoadmaps.jsx';
import Timetable from './Timetable.jsx';
import './community.css';

export default function Community({ profile, token, onUnauthenticated }) {
  const auth = { token, onUnauthenticated };
  const position = useRef(null);
  // 선택한 친구는 화면 메모리에서만 전달한다. URL과 history.state에 이름을 남기지 않는다.
  const [selection, setSelection] = useState(null);
  const { pathname, search } = useLocation();
  const back = '/community' + search;
  const tracks = useRead(/^\/community\/?$|\/(write|edit)\/?$/.test(pathname) ? '/tracks' : null, auth);
  const friends = /^\/community\/friends(?:\/|$)/.test(pathname);
  useEffect(() => {
    setSelection(prev => prev?.viewerId === profile.id &&
      pathname.startsWith('/community/friends/' + prev.friendshipId + '/') ? prev : null);
  }, [pathname, profile.id]);
  const status = useRead(friends ? null : '/community/status', auth);
  const until = status.data?.restrictedUntil;
  const props = { profile, auth, tracks, back, restricted: !!until };
  return <div className="community">
    {status.data && <CommunityNotice status={status.data} auth={auth} onChange={status.retry} />}
    <Routes>
      <Route path="friends/:friendshipId/roadmaps/:roadmapId?" element={
        <FriendRoadmaps key={profile.id + pathname} auth={auth} viewerId={profile.id}
          selection={selection} onSelect={setSelection} />} />
      <Route index element={<Feed {...props} position={position} />} />
      <Route path="friends" element={<Friends onSelect={setSelection} key={profile.id} viewerId={profile.id} auth={auth} />} />
      <Route path="friends/:friendshipId?/timetable" element={<Timetable key={profile.id + pathname} auth={auth} viewerId={profile.id}
          selection={selection} onSelect={setSelection} />} />
      <Route path="write" element={<CommunityForm {...props} />} />
      <Route path="posts/:postId" element={<CommunityPost key={pathname} auth={auth} back={back} restricted={!!until} />} />
      <Route path="posts/:postId/edit" element={<CommunityForm key={pathname} {...props} />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  </div>;
}

function trackLabel(profile, id) {
  if (profile.actualPrimaryTrack?.id === id) return '내 1트랙';
  if (profile.actualSecondaryTrack?.id === id) return '내 2트랙';
  return '';
}

function TrackDialog({ tracks, profile, selected, select, close }) {
  const ref = useRef(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    const node = ref.current;
    const trigger = document.activeElement;
    node.showModal();
    node.querySelector('input').focus();
    return () => {
      node.close();
      trigger?.focus({ preventScroll: true });
    };
  }, []);
  const items = tracks.data?.items.filter(t => t.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <dialog className="cm-dialog" ref={ref} onCancel={close} aria-labelledby="cm-tracks">
    <div className="split"><h2 id="cm-tracks">트랙 둘러보기</h2>
      <button type="button" className="cm-link" onClick={close}>닫기</button></div>
    <input type="search" aria-label="트랙명 검색" placeholder="트랙명 검색" value={query}
      onChange={e => setQuery(e.target.value)} />
    <Feedback result={tracks} loading="트랙을 불러오는 중…" />
    <div className="cm-options">
      {items?.map(t => <button key={t.id} type="button" aria-pressed={selected === t.id}
        onClick={() => { select(t.id); close(); }}>
        {t.name} <small>{trackLabel(profile, t.id)}</small>
      </button>)}
      {items?.length === 0 && <p>일치하는 트랙이 없습니다.</p>}
    </div>
  </dialog>;
}

function Search({ initial, change }) {
  const [query, setQuery] = useState(initial);
  const tooLong = lengthOf(query) > 50;
  return <form role="search" onSubmit={e => {
    e.preventDefault();
    if (!tooLong) change({ query });
  }}>
    <input type="search" placeholder="제목 또는 본문 검색" aria-label="제목 또는 본문 검색"
      value={query} onChange={e => setQuery(e.target.value)} />
    {(query || initial) && <button className="cm-link" type="button" onClick={() => {
      setQuery('');
      if (initial) change({ query: '' });
    }}>지우기</button>}
    <button className="button secondary" disabled={tooLong}>검색</button>
    {tooLong && <span className="form-error" role="alert">검색어는 50자 이내로 입력해 주세요.</span>}
  </form>;
}

function Feed({ auth, profile, tracks, position, restricted }) {
  const [params, setParams] = useSearchParams();
  const { search, state, key } = useLocation();
  const [open, setOpen] = useState(false);
  const [selectedTag, setSelectedTag] = useState(null);
  const [loading, setLoading] = useState('게시글을 불러오는 중…');
  const feed = useRead(feedPath(params), auth);
  const selected = feed.data ? feed.data.trackId ?? 'all' : currentTrack(profile, params);
  const all = selected === 'all';
  const mine = [profile.actualPrimaryTrack, profile.actualSecondaryTrack].filter(Boolean);
  const options = tracks.data?.items ?? mine;
  const name = options.find(t => t.id === selected)?.name;
  const category = params.get('category') ?? '';
  const query = params.get('query') ?? '';
  const related = params.get('relatedTrackId') ?? '';
  const cursor = params.get('cursor');
  const filtered = !!(query || related || category);
  const page = feed.data;
  const featured = useRead(roadmapPath(selected, related, 'recommended'), auth);
  const candidate = emptyFeed(page, params);
  // 관련 트랙만 적용한 결과가 비어도 게시판 자체가 비어 있는지 별도로 확인한다.
  const board = useRead(candidate && related ? posts + '?trackId=' + selected + '&limit=1' : null, auth);
  const empty = candidate && (!related || board.data?.items.length === 0);
  const alumni = useRead(empty ? roadmapPath(selected, related, 'alumni') : null, auth);
  const trail = state?.trail ?? [];
  const community = { pathname: '/community', search, key: state?.scrollKey ?? key, trail };
  const links = { selected, related, community, feedReady: Boolean(page || feed.error) };

  useEffect(() => {
    if (!page || (!featured.data && !featured.error)) return;
    const saved = position.current;
    if (saved?.search === search) {
      document.getElementById('post-' + saved.id)?.focus({ preventScroll: true });
      window.scrollTo(0, saved.y);
      position.current = null;
    }
  }, [page, position, search, featured.data, featured.error]);

  function change(fields, message = '검색 중…', previous = []) {
    position.current = null;
    if ('cursor' in fields) window.scrollTo(0, 0);
    setLoading(message);
    setParams(feedParams(params, fields), { state: { trail: previous } });
  }
  const reset = () => change({ category: '', relatedTrackId: '', query: '' });
  const select = trackId => change({ trackId }, '트랙을 변경하는 중…');
  const write = '/community/write' + search;
  return <>
    <header className="cm-head">
      <div><div className="cm-section">커뮤니티 {trackLabel(profile, selected) && <span className="badge">{trackLabel(profile, selected)}</span>}</div>
        <h1 tabIndex={-1}>{all ? '전체 게시글' : name ?? (tracks.data ? '트랙 확인 필요' : '트랙 게시판')}</h1>
      </div>
      <div className="friend-actions">
        <Link className="button secondary" to="/community/friends" state={{ boardSearch: search }}>친구 관리</Link>
        {!restricted && <Link className="button" to={write}>글쓰기</Link>}
      </div>
      <p>수강 정보부터 프로젝트와 진로 고민까지 함께 나눠보세요.</p>
    </header>
    <div className="cm-switch" role="group" aria-label="게시판 선택">
      {mine.map(t => <button type="button" key={t.id} aria-pressed={selected === t.id}
        onClick={() => select(t.id)}>{t.name}</button>)}
      <button type="button" aria-pressed={all} onClick={() => select('all')}>전체 게시글</button>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>트랙 둘러보기 <span aria-hidden="true">⌄</span></button>
    </div>
    {open && <TrackDialog {...{ tracks, profile, selected, select }} close={() => setOpen(false)} />}
    <CommunityRoadmaps {...links} result={featured} />
    <section className="cm-list" aria-label="게시글 목록">
      <div className="cm-tabs" role="group" aria-label="카테고리">
        {Object.entries({ '': '전체', ...categories }).map(([id, label]) =>
          <button key={id} type="button" aria-pressed={id === category}
            onClick={() => change({ category: id }, '카테고리를 변경하는 중…')}>{label}</button>)}
      </div>
      <div className="cm-tools">
        <select aria-label="관련 트랙 필터" value={related} onChange={e => change({ relatedTrackId: e.target.value })}>
          <option value="">관련 트랙 전체</option>
          <TrackOptions tracks={options} exclude={selected} />
        </select>
        <Search key={search} initial={query} change={change} />
        {filtered && <button className="cm-link" onClick={reset}>필터 초기화</button>}
      </div>
      {tracks.error && <Feedback result={tracks} />}
      <Feedback result={feed} loading={loading} />
      {page?.items.map(post => {
        const { visible, hiddenCount } = splitVisibleTags(post.courseTags, 3);
        return <article className="cm-row" key={post.id}>
          <Tags post={post} showTrack={all} />
          <h2>
            <Link className="cm-row-link" id={'post-' + post.id}
              to={posts + '/' + post.id + search} state={{ trail }}
              onClick={() => { position.current = { id: post.id, search, y: window.scrollY }; }}>
              {post.title}
            </Link>
          </h2>
          <p>{post.preview}</p>
          {visible.length > 0 && <ul className="cm-course-tags compact" aria-label="관련 교과목">
            {visible.map(tag => <li key={tag.id}>
              <button type="button" className="cm-course-chip" aria-haspopup="dialog"
                aria-label={`${tag.name} 교과목 상세 정보 확인`}
                onClick={() => setSelectedTag(tag)}>
                <span>{tag.name}</span>
              </button>
            </li>)}
            {hiddenCount > 0 && <li className="cm-course-more" aria-label={`외 관련 교과목 ${hiddenCount}개`}>+{hiddenCount}</li>}
          </ul>}
          <div className="split"><Byline item={post} /><span className="cm-count">댓글 {post.commentCount}</span></div>
        </article>;
      })}
      {page?.items.length === 0 && <div className="cm-message">
        {!empty ? <><h2>조건에 맞는 게시글이 없어요.</h2>
          <button className="cm-link" onClick={reset}>검색 조건 초기화</button></> :
          <><h2>아직 작성된 게시글이 없어요.</h2>{!restricted && <Link to={write}>이 트랙의 첫 번째 이야기를 남겨보세요.</Link>}</>}
      </div>}
      {candidate && related && board.error && <Feedback result={board} />}
      {empty && <CommunityRoadmaps {...links} result={alumni} alumni featured={featured.data} />}
      {(cursor || page?.nextCursor) && <div className="cm-pages">
        {cursor && <button className="button secondary" onClick={() => change({ cursor: trail.at(-1) },
          '이전 게시글을 불러오는 중…', trail.slice(0, -1))}>이전 페이지</button>}
        {page?.nextCursor && <button className="button secondary" onClick={() =>
          change({ cursor: page.nextCursor }, '다음 게시글을 불러오는 중…', [...trail, cursor])}>다음 페이지</button>}
      </div>}
    </section>
    {selectedTag && <CourseTagDialog tag={selectedTag} auth={auth} close={() => setSelectedTag(null)} />}
  </>;
}
