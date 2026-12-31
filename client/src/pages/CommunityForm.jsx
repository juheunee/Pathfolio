import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { isRoadmapId } from '../api.js';
import { categories, currentTrack, lengthOf, mayEdit, postBody, posts } from '../communityApi.js';
import { normalizeCourseTags, sameCourseTagIds } from '../communityCourseTags.js';
import { Feedback, TrackOptions, useRead, useWrite } from '../components/CommunityShared.jsx';
import CourseTagPicker from '../components/CourseTagPicker.jsx';
import PageTitle from '../components/PageTitle.jsx';
import Tip from '../components/Tip.jsx';

function useDraftWarning(dirty) {
  useEffect(() => {
    if (!dirty) return;
    const discard = () => window.confirm('저장하지 않은 내용을 버리고 이동할까요?');
    function link(e) {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (e.target.closest('a[href], .logout') && !discard()) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    function unload(e) {
      e.preventDefault();
      e.returnValue = '';
    }
    const index = history.state?.idx;
    function back(e) {
      const delta = index - e.state?.idx;
      if (delta && !discard()) {
        e.stopImmediatePropagation();
        history.go(delta);
      }
    }
    document.addEventListener('click', link, true);
    window.addEventListener('beforeunload', unload);
    window.addEventListener('popstate', back, true);
    return () => {
      document.removeEventListener('click', link, true);
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('popstate', back, true);
    };
  }, [dirty]);
}

export default function CommunityForm({ profile, auth, tracks, back }) {
  const { postId } = useParams();
  const [params] = useSearchParams();
  const result = useRead(isRoadmapId(postId) ? posts + '/' + postId : null, auth);
  const post = result.data;
  if (postId && !isRoadmapId(postId)) return <div className="cm-message" role="alert"><p>잘못된 게시글 주소예요.</p><Link className="button secondary" to={back}>목록으로</Link></div>;
  return <>
    <PageTitle title={postId ? '게시글 수정' : '글쓰기'} />
    <Feedback result={tracks} loading="트랙을 불러오는 중…" />
    {postId && <Feedback result={result} loading="게시글을 불러오는 중…" />}
    {post && !mayEdit(post) && <p role="alert">이 게시글을 수정할 권한이 없어요.</p>}
    {tracks.data && (!postId || mayEdit(post)) ?
      <Editor {...{ auth, post, back }} tracks={tracks.data.items} selected={currentTrack(profile, params)} />
      : <Link className="cm-back" to={back}>← 목록으로</Link>}
  </>;
}

function Editor({ auth, post, tracks, selected, back }) {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const save = useWrite(auth);
  const initial = {
    trackId: post?.track.id ?? tracks.find(t => t.id === selected)?.id ?? '',
    category: post?.category ?? '', relatedTrackId: post?.relatedTrack?.id ?? '',
    title: post?.title ?? '', content: post?.content ?? '',
    courseTags: normalizeCourseTags(post?.courseTags),
  };
  const [draft, setDraft] = useState(initial);
  const editing = !!post;
  const tagsChanged = !sameCourseTagIds(draft.courseTags, initial.courseTags);
  const dirty = ['trackId', 'category', 'relatedTrackId', 'title', 'content'].some(key => draft[key] !== initial[key]) || tagsChanged;
  useDraftWarning(dirty);
  const detail = posts + '/' + post?.id;
  function field(name) {
    return { value: draft[name], onChange: e => {
      const value = e.target.value;
      save.clear();
      setDraft(prev => ({ ...prev, [name]: value,
        ...(name === 'trackId' && value === prev.relatedTrackId && { relatedTrackId: '' }) }));
    } };
  }
  function submit(e) {
    e.preventDefault();
    save.send(editing ? detail : posts, editing ? 'PATCH' : 'POST', () => {
      // 수정 시 태그를 바꾸지 않았으면 courseIds를 생략해 기존 태그를 보존하고, 전체 제거 시 빈 배열을 보낸다.
      const courseIds = editing
        ? (tagsChanged ? draft.courseTags.map(tag => tag.id) : undefined)
        : (draft.courseTags.length ? draft.courseTags.map(tag => tag.id) : undefined);
      return postBody({ ...draft, courseIds }, editing);
    }, data => {
      const destination = editing ? search : '?trackId=' + draft.trackId;
      navigate(posts + '/' + data.id + destination, { replace: true, state: editing ? state : null });
    });
  }
  if ([403, 404].includes(save.error?.status) && save.error.code !== 'COMMUNITY_RESTRICTED') return <div role="alert" className="cm-message">
    <p>{save.error.status === 404 ? '삭제되었거나 볼 수 없는 게시글이에요.' : '게시글을 저장할 권한이 없어요.'}</p>
    <Link className="button secondary" to={back}>목록으로</Link>
  </div>;
  return <form className="cm-editor panel" onSubmit={submit}>
    <fieldset disabled={save.busy}>
      <div className="cm-fields">
        <label>게시판<select {...field('trackId')} disabled={editing}>
          <option value="">게시판 선택</option><TrackOptions tracks={tracks} />
        </select></label>
        <label>카테고리<select {...field('category')}>
          <option value="">카테고리 선택</option>
          {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <div className="cm-field">
          <span><Tip text="글에서 함께 다루는 다른 트랙이에요. 게시판에서 관련 트랙을 고르면 이 글을 찾을 수 있어요.">관련 트랙</Tip> (선택)</span>
          <select aria-label="관련 트랙 (선택)" {...field('relatedTrackId')}>
            <option value="">없음</option><TrackOptions tracks={tracks} exclude={draft.trackId} />
          </select>
        </div>
      </div>
      <label>제목<input {...field('title')} placeholder="질문이나 경험을 한 줄로 정리해 주세요" />
        <small>{lengthOf(draft.title)} / 100자</small></label>
      <label>본문<textarea {...field('content')} rows={12} placeholder="나누고 싶은 내용을 작성해 주세요" />
        <small>{lengthOf(draft.content)} / 5,000자</small></label>
      <CourseTagPicker auth={auth} value={draft.courseTags} disabled={save.busy}
        onChange={courseTags => {
          save.clear();
          setDraft(prev => ({ ...prev, courseTags }));
        }} />
    </fieldset>
    {save.error && <p role="alert" className="form-error">{save.error.message}</p>}
    <div className="actions">
      {!save.busy && <Link to={editing ? detail + search : back} state={state} className="button secondary">취소</Link>}
      <button className="button" disabled={save.busy || (editing && !dirty)}>
        {save.busy ? '저장 중…' : editing ? '저장' : '등록'}</button>
    </div>
  </form>;
}
