import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { isRoadmapId } from '../api.js';
import { commentBody, lengthOf, mayDelete, mayEdit, posts } from '../communityApi.js';
import { normalizeCourseTags } from '../communityCourseTags.js';
import { Byline, Feedback, Tags, useRead, useWrite } from '../components/CommunityShared.jsx';
import CourseTagDialog from '../components/CourseTagDialog.jsx';
import Icon from '../components/Icon.jsx';
import ReportDialog from '../components/ReportDialog.jsx';
import SharingDialog from '../components/SharingDialog.jsx';
import Tip from '../components/Tip.jsx';

export default function CommunityPost({ auth, back, restricted }) {
  const { postId } = useParams();
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const path = isRoadmapId(postId) ? posts + '/' + postId : null;
  const detail = useRead(path, auth);
  const replies = useRead(path && path + '/comments', auth);
  const remove = useWrite(auth);
  const [reporting, setReporting] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedTag, setSelectedTag] = useState(null);
  const post = detail.data;
  const courseTags = normalizeCourseTags(post?.courseTags);
  const missing = !path || [detail, replies, remove].some(result => result.error?.status === 404);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  function refresh() {
    detail.retry();
    replies.retry();
  }
  return <>
    <Link className="cm-back" to={back} state={state}>← 게시판</Link>
    {missing ? <h1 tabIndex={-1} className="cm-message">삭제되었거나 볼 수 없는 게시글이에요.</h1> : <>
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
            {!post.isMine && <button type="button" className="cm-link cm-report" onClick={() => setReporting({ postId: post.id })}>신고</button>}
            {mayEdit(post) && !restricted && <Tip text="수정"><Link className="icon-button" aria-label="게시글 수정"
              to={path + '/edit' + search} state={state}><Icon name="pencil" /></Link></Tip>}
            {mayDelete(post) && <Tip text="삭제"><button type="button" className="icon-button delete" aria-label="게시글 삭제"
              onClick={() => { remove.clear(); setDeleting(true); }}><Icon name="trash" /></button></Tip>}
          </div>
        </div>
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
                    {[tag.code, tag.credits != null ? `${tag.credits}학점` : null].filter(Boolean).join(' / ')}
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
      {deleting && post && <DeleteDialog name="게시글" text={post.title} note={(post.commentCount > 0 ? '댓글도 함께 삭제되며 ' : '') + '복구할 수 없어요.'} action={remove}
        onClose={() => setDeleting(false)}
        onDelete={() => remove.send(path, 'DELETE', null, () => navigate(back, { replace: true, state }), refresh)} />}
      {selectedTag && <CourseTagDialog tag={selectedTag} auth={auth} close={() => setSelectedTag(null)} />}
    </>}
  </>;
}

// 게시글, 댓글 삭제 확인 창. action 은 useWrite 결과
function DeleteDialog({ name, text, note, action, onClose, onDelete }) {
  return <SharingDialog busy={action.busy} onClose={onClose}>
    <h2 id="sharing-title">{name} 삭제</h2>
    <p className="cm-hidden-text"><span>{text}</span></p>
    <p>{note}</p>
    {action.error && <p role="alert">{action.error.message}</p>}
    <div className="actions">
      <button type="button" className="button secondary" disabled={action.busy} onClick={onClose}>취소</button>
      <button type="button" className="button danger" disabled={action.busy} onClick={onDelete}>{action.busy ? '삭제 중…' : '삭제'}</button>
    </div>
  </SharingDialog>;
}

function Comments({ items, auth, path, refresh, restricted, report }) {
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [edited, setEdited] = useState('');
  const action = useWrite(auth);
  const [failed, setFailed] = useState(null);
  const [deleting, setDeleting] = useState(null);
  function change(id, method, payload) {
    setFailed(id);
    action.send(id ? '/community/comments/' + id : path + '/comments', method, payload, refresh, refresh);
  }
  function cancel() {
    setEditing(null);
    setEdited('');
    action.clear();
  }
  const failure = id => action.error && !deleting && failed === id &&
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
          {id && <button type="button" className="button secondary" disabled={action.busy} onClick={cancel}>취소</button>}
          <button className="button" disabled={action.busy || !value.trim() || lengthOf(value) > 1000}>
            {id ? '저장' : '등록'}</button>
        </div>
      </div>
    </form>;
  }
  return <>
    {!items.length && <p>아직 댓글이 없어요.</p>}
    {items.map(item => <article key={item.id}>
      <div className="split">
        <Byline item={item} />
        {!editing && <div className="actions">
          {!item.isMine && <button type="button" className="cm-link cm-report" onClick={() => report(item.id)}>신고</button>}
          {mayEdit(item) && !restricted && <Tip text="수정"><button type="button" className="icon-button" aria-label="댓글 수정"
            disabled={action.busy} onClick={() => {
              action.clear(); setEditing(item.id); setEdited(item.content);
            }}><Icon name="pencil" /></button></Tip>}
          {mayDelete(item) && <Tip text="삭제"><button type="button" className="icon-button delete" aria-label="댓글 삭제"
            disabled={action.busy} onClick={() => { action.clear(); setDeleting(item); }}><Icon name="trash" /></button></Tip>}
        </div>}
      </div>
      {editing === item.id ? form(item.id, edited, setEdited) :
        <><p className="cm-body">{item.content}</p>{failure(item.id)}</>}
    </article>)}
    {!editing && !restricted && form(null, draft, setDraft)}
    {deleting && <DeleteDialog name="댓글" text={deleting.content} note="복구할 수 없어요." action={action}
      onClose={() => { action.clear(); setDeleting(null); }} onDelete={() => change(deleting.id, 'DELETE')} />}
  </>;
}
