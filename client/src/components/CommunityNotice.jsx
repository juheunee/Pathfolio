import React, { useState } from 'react';
import { Link } from 'react-router';
import { appealBody, hideText, lengthOf, noticeText, posts, targetNames } from '../communityApi.js';
import { useWrite } from './CommunityShared.jsx';
import ReportRules from './ReportRules.jsx';
import SharingDialog from './SharingDialog.jsx';
import Tip from './Tip.jsx';

// 커뮤니티 맨 위의 이용 정지, 숨겨진 내 글과 댓글, 소명 안내. status 는 GET /community/status 응답
export default function CommunityNotice({ status, auth, onChange, rules = true }) {
  const [target, setTarget] = useState(null);
  const notice = noticeText(status);
  if (!notice) return null;
  return <section className="cm-restricted" aria-label="신고와 이용 정지">
    <div className="split">
      <p role="status"><strong>{notice.title}</strong>{notice.detail}</p>
      {rules && <ReportRules />}
    </div>
    {status.hides.length > 0 && <details>
      <summary>어떤 글인지 보기</summary>
      <ul>
      {status.hides.map(hide => <li key={hide.id}>
        <div>
          <p className="cm-hidden-text"><span className="badge">{targetNames[hide.targetType]}</span><span>{hide.text}</span></p>
          <p>{hideText(hide)}</p>
        </div>
        {hide.state === 'OPEN' && <Tip text="관리자에게 이유를 설명하고 다시 보이게 해 달라고 요청해요.">
          <button type="button" className="button secondary" onClick={() => setTarget(hide)}>소명 요청</button></Tip>}
        {hide.state === 'RESTORED' && <Link className="button secondary" to={posts + '/' + hide.postId}>글 보기</Link>}
      </li>)}
      </ul>
    </details>}
    {target && <AppealDialog hide={target} auth={auth} onClose={() => setTarget(null)}
      onSent={() => { setTarget(null); onChange(); }} />}
  </section>;
}

function AppealDialog({ hide, auth, onClose, onSent }) {
  const action = useWrite(auth);
  const [content, setContent] = useState('');
  function submit(e) {
    e.preventDefault();
    action.send('/community/hides/' + hide.id + '/appeal', 'POST', () => appealBody(content), onSent);
  }
  return <SharingDialog busy={action.busy} onClose={onClose}>
    <h2 id="sharing-title">소명 요청</h2>
    <p className="cm-hidden-text"><span className="badge">{targetNames[hide.targetType]}</span><span>{hide.text}</span></p>
    <form onSubmit={submit}>
      <label className="field">소명 사유
        <textarea rows={5} value={content} disabled={action.busy} placeholder="어떤 뜻으로 쓴 글인지 적어 주세요"
          onChange={e => { action.clear(); setContent(e.target.value); }} />
        <small>{lengthOf(content)} / 500자</small>
      </label>
      <p>한 번만 보낼 수 있고, 보낸 뒤에는 고칠 수 없어요.</p>
      {action.error && <p role="alert">{action.error.message}</p>}
      <div className="actions">
        <button type="button" className="button secondary" disabled={action.busy} onClick={onClose}>취소</button>
        <button className="button" disabled={action.busy || !content.trim()}>보내기</button>
      </div>
    </form>
  </SharingDialog>;
}
