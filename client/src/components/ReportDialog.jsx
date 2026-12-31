import React, { useState } from 'react';
import { lengthOf, reportBody, reportReasons } from '../communityApi.js';
import { useWrite } from './CommunityShared.jsx';
import ReportRules from './ReportRules.jsx';
import SharingDialog from './SharingDialog.jsx';

// 글, 댓글 신고 창. target 은 { postId } 또는 { commentId }
export default function ReportDialog({ target, auth, onClose }) {
  const action = useWrite(auth);
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [done, setDone] = useState(false);
  const name = target.commentId ? '댓글' : '게시글';
  function submit(e) {
    e.preventDefault();
    action.send('/community/reports', 'POST', () => reportBody(target, reason, detail), () => setDone(true));
  }
  if (done) return <SharingDialog onClose={onClose}>
    <h2 id="sharing-title">신고를 접수했어요</h2>
    <p role="status">신고가 5건 모이면 자동으로 숨겨져요. 누가 신고했는지는 작성자에게 알리지 않아요.</p>
    <div className="actions"><button type="button" className="button" autoFocus onClick={onClose}>확인</button></div>
  </SharingDialog>;
  return <SharingDialog busy={action.busy} onClose={onClose}>
    <div className="split">
      <h2 id="sharing-title">{name} 신고</h2>
      <ReportRules />
    </div>
    <form onSubmit={submit}>
      <fieldset className="report-reasons" disabled={action.busy} aria-label="신고 사유">
        {Object.entries(reportReasons).map(([value, label]) => <label key={value} className="share-option">
          <input type="radio" name="reason" value={value} checked={reason === value}
            onChange={() => { action.clear(); setReason(value); }} />{label}
        </label>)}
      </fieldset>
      <label className="field">자세한 내용 {reason === 'OTHER' ? '(필수)' : '(선택)'}
        <textarea rows={3} value={detail} disabled={action.busy} placeholder="관리자가 참고할 내용을 적어 주세요"
          onChange={e => { action.clear(); setDetail(e.target.value); }} />
        <small>{lengthOf(detail)} / 300자</small>
      </label>
      {action.error && <p role="alert">{action.error.status === 404 ? '이미 삭제되었거나 볼 수 없는 ' + name + '이에요.' : action.error.message}</p>}
      <div className="actions">
        <button type="button" className="button secondary" disabled={action.busy} onClick={onClose}>취소</button>
        <button className="button" disabled={action.busy || !reason}>신고하기</button>
      </div>
    </form>
  </SharingDialog>;
}
