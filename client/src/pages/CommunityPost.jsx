import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { isRoadmapId } from '../api.js';
import { commentBody, lengthOf, mayDelete, mayEdit, posts } from '../communityApi.js';
import { normalizeCourseTags } from '../communityCourseTags.js';
import { Byline, Feedback, Tags, useRead, useWrite } from '../components/CommunityShared.jsx';
import CourseTagDialog from '../components/CourseTagDialog.jsx';
import ReportDialog from '../components/ReportDialog.jsx';

export default function CommunityPost({ auth, back, restricted }) {
  const { postId } = useParams();
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const path = isRoadmapId(postId) ? posts + '/' + postId : null;
  const detail = useRead(path, auth);
  const replies = useRead(path && path + '/comments', auth);
  const remove = useWrite(auth);
  const [reporting, setReporting] = useState(null);
  const [selectedTag, setSelectedTag] = useState(null);
  const post = detail.data;
  const courseTags = normalizeCourseTags(post?.courseTags);
  const missing = !path || [detail, replies, remove].some(result => result.error?.status === 404);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  function refresh() {
    detail.retry();
    replies.retry();
  }
  function deletePost() {
    if (window.confirm('이 게시글을 삭제할까요? 댓글도 볼 수 없게 됩니다.')) {
      remove.send(path, 'DELETE', null, () => navigate(back, { replace: true, state }), refresh);
    }
  }
  return <>
    <Link className="cm-back" to={back} state={state}>← 목록으로</Link>
    {missing ? <h1 tabIndex={-1} className="cm-message">삭제되었거나 볼 수 없는 게시글입니다.</h1> : <>
      <Feedback result={detail} loading="게시글을 불러오는 중…" />
      {post && <article className="cm-article panel">
        <div className="split">
          <Tags post={post} showTrack />
          <Byline item={post} showAuthor={false} />
        </div>
        {!post.isMine && <Byline item={post} showDate={false} />}
        <div className="split cm-title">
          <h1 tabIndex={-1}>{post.title}</h1>
          <div className="actions">
            {!post.isMine && <button className="cm-link" onClick={() => setReporting({ postId: post.id })}>신고</button>}
            {mayEdit(post) && !restricted && !remove.busy && <Link className="cm-link" to={path + '/edit' + search} state={state}>수정</Link>}
            {mayDelete(post) && <button className="cm-link cm-danger" disabled={remove.busy} onClick={deletePost}>삭제</button>}
          </div>
        </div>
        {remove.error && <p role="alert" className="form-error">{remove.error.message}</p>}
        <p className="cm-body">{post.content}</p>
        {courseTags.length > 0 && <section className="cm-post-courses" aria-label="관련 교과목">
          <h2>관련 교과목</h2>
          <ul className="cm-course-tags cm-course-tags-detail">
            {courseTags.map(tag => <li key={tag.id}>
              <button type="button" className="cm-course-card" aria-haspopup="dialog"
                aria-label={`${tag.name} 교과목 상세 정보 확인`}
                onClick={() => setSelectedTag(tag)}>
                <span className="cm-course-card-main">
                  <strong>{tag.name}</strong>
                  {(tag.code || tag.credits != null) && <small>
                    {[tag.code, tag.credits != null ? `${tag.credits}학점` : null].filter(Boolean).join(' · ')}
                  </small>}
                </span>
                <span className="cm-course-arrow" aria-hidden="true">›</span>
              </button>
            </li>)}
          </ul>
        </section>}
      </article>}
      {post && <section className="cm-thread panel" aria-label="댓글">
        <h2>댓글 {replies.data?.items.length ?? post.commentCount}</h2>
        <Feedback result={replies} loading="댓글을 불러오는 중…" />
        {replies.data && <Comments items={replies.data.items} auth={auth} path={path} refresh={refresh}
          restricted={restricted} report={commentId => setReporting({ commentId })} />}
      </section>}
      {reporting && <ReportDialog target={reporting} auth={auth} onClose={() => setReporting(null)} />}
      {selectedTag && <CourseTagDialog tag={selectedTag} auth={auth} close={() => setSelectedTag(null)} />}
    </>}
  </>;
}

function Comments({ items, auth, path, refresh, restricted, report }) {
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [edited, setEdited] = useState('');
  const action = useWrite(auth);
  const [failed, setFailed] = useState(null);
  function change(id, method, payload) {
    setFailed(id);
    action.send(id ? '/community/comments/' + id : path + '/comments', method, payload, refresh, refresh);
  }
  function cancel() {
    setEditing(null);
    setEdited('');
    action.clear();
  }
  const failure = id => action.error && failed === id &&
    <p role="alert" className="form-error">{action.error.message}</p>;
  function form(id, value, setValue) {
    return <form onSubmit={e => {
      e.preventDefault();
      change(id, id ? 'PATCH' : 'POST', () => commentBody(value));
    }}>
      <textarea rows={3} autoFocus={!!id} aria-label={id ? '댓글 수정 내용' : '댓글 내용'}
        placeholder="경험이나 답변을 남겨보세요" value={value} disabled={action.busy}
        onChange={e => { action.clear(); setValue(e.target.value); }} />
      {failure(id)}
      <div className="split">
        <small>{lengthOf(value)} / 1,000자</small>
        <div className="actions">
          {(id || value) && <button type="button" className="cm-link" disabled={action.busy}
            onClick={() => { if (id) cancel(); else { setDraft(''); action.clear(); } }}>취소</button>}
          <button className="button" disabled={action.busy || !value.trim() || lengthOf(value) > 1000}>
            {id ? '수정 저장' : '댓글 등록'}</button>
        </div>
      </div>
    </form>;
  }
  return <>
    {!items.length && <p>아직 댓글이 없어요.{!restricted && ' 첫 번째 답변을 남겨보세요.'}</p>}
    {items.map(item => <article key={item.id}>
      <div className="split">
        <Byline item={item} />
        {!editing && <div className="actions">
          {!item.isMine && <button className="cm-link" onClick={() => report(item.id)}>신고</button>}
          {mayEdit(item) && !restricted && <button className="cm-link" disabled={action.busy} onClick={() => {
            action.clear(); setEditing(item.id); setEdited(item.content);
          }}>수정</button>}
          {mayDelete(item) && <button className="cm-link cm-danger" disabled={action.busy} onClick={() => {
            if (window.confirm('이 댓글을 삭제할까요?')) change(item.id, 'DELETE');
          }}>삭제</button>}
        </div>}
      </div>
      {editing === item.id ? form(item.id, edited, setEdited) :
        <><p className="cm-body">{item.content}</p>{failure(item.id)}</>}
    </article>)}
    {!editing && !restricted && form(null, draft, setDraft)}
  </>;
}
