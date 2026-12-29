import React, { useEffect, useState } from 'react';
import { decideReport, listReports, reasonText, reportTabs } from '../adminReports.js';
import { date } from '../components/CommunityShared.jsx';
import PageTitle from '../components/PageTitle.jsx';
import Tip from '../components/Tip.jsx';
import './adminReports.css';

const time = value => date.format(new Date(value));

// S-24 신고 관리: 신고된 글과 댓글의 확인, 숨김과 해제
export default function AdminReports({ token, onUnauthenticated }) {
  const [tab, setTab] = useState('OPEN');
  const [request, setRequest] = useState({ cursor: null });
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', error: false });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    listReports({ token, onUnauthenticated, signal }, tab, request.cursor).then(data => {
      if (!signal.aborted) setPage(prev => ({ items: request.cursor ? [...prev.items, ...data.items] : data.items, next: data.nextCursor }));
    }).catch(err => { if (!signal.aborted && err.status !== 401) setError(err.message); });
    return () => controller.abort();
  }, [token, onUnauthenticated, tab, request]);

  function reload(cursor = null) {
    setError('');
    if (!cursor) setPage(null);
    setRequest({ cursor });
  }
  function select(status) {
    if (status === tab) return;
    setMessage({ text: '', error: false });
    setTab(status);
    reload();
  }
  async function decide(item, status, done) {
    setBusy(true);
    try {
      await decideReport({ token, onUnauthenticated }, item, status);
      setMessage({ text: done, error: false });
      reload();
    } catch (err) {
      if (err.status !== 401) setMessage({ text: err.message, error: true });
      if (err.status === 409) reload();
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageTitle title="신고 관리" />
    <div className="report-tabs" role="group" aria-label="처리 상태">
      {Object.entries(reportTabs).map(([status, label]) => <button key={status} type="button" disabled={busy}
        aria-pressed={status === tab} onClick={() => select(status)}>{label}</button>)}
    </div>
    {message.text && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'form-error' : 'callout'}>{message.text}</p>}
    {!page && !error && <p role="status">신고를 불러오는 중입니다.</p>}
    {page?.items.length === 0 && <section className="panel"><p>{reportTabs[tab]}이 없습니다.</p></section>}
    {page?.items.map(item => <ReportItem key={item.id} {...{ item, busy, decide }} />)}
    {error && <section className="panel" role="alert">
      <h2>신고를 불러오지 못했습니다</h2>
      <p>{error}</p>
      <button type="button" className="button secondary" onClick={() => reload(request.cursor)}>다시 시도</button>
    </section>}
    {page?.next && !error && <div className="actions">
      <button type="button" className="button secondary" disabled={busy} onClick={() => reload(page.next)}>더 보기</button>
    </div>}
  </>;
}

function Content({ label, title, content, earlier }) {
  return <div className={'report-content' + (earlier ? ' earlier' : '')}>
    {label && <strong>{label}</strong>}
    {title && <h2>{title}</h2>}
    <p>{content}</p>
  </div>;
}

function ReportItem({ item, busy, decide }) {
  const name = item.targetType === 'POST' ? '게시글' : '댓글';
  const edited = item.earlierVersions.length > 0;
  const { hiddenCount, restrictedUntil } = item.author;
  return <article className="panel report-item">
    <div className="split">
      <div className="report-badges">
        <span className="badge">{name}</span>
        {edited && <span className="badge amber"><Tip text="신고된 뒤에 작성자가 내용을 고쳤습니다.">신고 후 수정</Tip></span>}
        {item.isDeleted && <span className="badge amber">작성자가 삭제함</span>}
      </div>
      <small>첫 신고 {time(item.firstReportedAt)}{item.resolvedAt && ' / 처리 ' + time(item.resolvedAt)}</small>
    </div>
    {item.targetType === 'COMMENT' && <small>원글: {item.postTitle}</small>}
    {item.earlierVersions.map((version, i) => <Content key={i} earlier {...version}
      label={'신고 당시 내용' + (item.earlierVersions.length > 1 ? ' ' + (i + 1) : '') + (version.reportCount === item.reportCount ? '' : ' (신고 ' + version.reportCount + '건)')} />)}
    <Content title={item.title} content={item.content}
      label={item.isDeleted ? '삭제 직전 내용' : edited ? '지금 내용' : ''} />
    <div className="report-foot">
      <dl>
        <dt>신고 사유</dt><dd>{reasonText(item.reasons)}</dd>
        {item.details.length > 0 && <><dt>신고 내용</dt><dd>{item.details.map((text, i) => <div key={i}>{text}</div>)}</dd></>}
        {(hiddenCount > 0 || restrictedUntil) && <><dt>작성자 이력</dt><dd>최근 1년 동안 숨긴 글과 댓글 {hiddenCount}개
          {restrictedUntil && <div>{time(restrictedUntil)}까지 <Tip text="최근 1년 동안 숨긴 글과 댓글이 2개면 3일, 3개면 7일, 4개부터 30일 동안 글과 댓글을 쓸 수 없습니다.">작성 제한</Tip> 중</div>}</dd></>}
      </dl>
      <div className="actions">
        {item.status === 'OPEN' && <>
          <Tip text="그대로 두고 신고를 끝냅니다."><button type="button" className="button secondary" disabled={busy}
            onClick={() => decide(item, 'DISMISSED', name + '을 그대로 유지했습니다.')}>유지하기</button></Tip>
          <Tip text="학생 화면에서 숨기고, 작성자에게 숨긴 사실을 알립니다."><button type="button" className="button danger" disabled={busy}
            onClick={() => decide(item, 'HIDDEN', name + '을 숨겼습니다.')}>숨기기</button></Tip>
        </>}
        {item.status === 'HIDDEN' && <button type="button" className="button secondary" disabled={busy}
          onClick={() => decide(item, 'DISMISSED', '숨김을 해제했습니다.')}>숨김 해제</button>}
      </div>
    </div>
  </article>;
}
