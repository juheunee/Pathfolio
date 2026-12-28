import React, { useRef, useState } from 'react';
import { eventCategories, importEvents, importSummary, targetText } from '../adminSchedule.js';
import { periodText } from '../academicEvents.js';

const statuses = { NEW: '등록 예정', DUPLICATE: '이미 있어 건너뜀', ERROR: '오류' };

// 학사일정 CSV 일괄 등록: 파일 선택 → 서버 검사 결과 미리보기 → 확인 후 등록
export default function EventImport({ auth, onImported }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', error: false });

  function reset() {
    setFile(null);
    setPreview(null);
  }

  async function run(action) {
    setBusy(true);
    setMessage({ text: '', error: false });
    try {
      await action();
    } catch (error) {
      if (error.status !== 401) setMessage({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  function choose(event) {
    const [chosen] = event.target.files;
    // 고친 뒤 같은 파일을 다시 골라도 change 이벤트가 생기도록 비움
    event.target.value = '';
    if (!chosen) return;
    reset();
    run(async () => {
      // 미리 본 내용과 등록하는 내용이 같도록 읽은 바이트를 보관
      const bytes = await chosen.arrayBuffer().catch(() => {
        throw new Error('파일을 읽지 못했습니다. 파일을 다시 선택해 주세요.');
      });
      setPreview(await importEvents(auth, bytes, true));
      setFile({ name: chosen.name, bytes });
    });
  }

  const register = () => run(async () => {
    const result = await importEvents(auth, file.bytes);
    reset();
    setMessage({ text: importSummary(result), error: false });
    onImported();
  });

  return <section className="panel" aria-labelledby="event-import-title">
    <h2 id="event-import-title">CSV로 여러 일정 등록</h2>
    <p>예시 파일을 Excel에서 채운 뒤 올려 주세요. 등록하기 전에 내용을 확인할 수 있습니다.</p>
    <div className="event-import-buttons">
      <a className="button secondary" href="/academic-events-template.csv" download="학사일정-예시.csv">예시 파일 받기</a>
      <button type="button" className="button" disabled={busy} onClick={() => input.current.click()}>CSV 파일 선택</button>
      <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={choose} />
    </div>
    {busy && <p role="status">{file ? '일정을 등록하는 중입니다.' : '파일을 확인하는 중입니다.'}</p>}
    {message.text && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'form-error' : undefined}>{message.text}</p>}
    {file && preview && <>
      <h3>{file.name}</h3>
      <p role="status">등록 예정 {preview.newCount}건, 건너뜀 {preview.duplicateCount}건, 오류 {preview.errorCount}건
        {preview.errorCount > 0 && '. 오류를 모두 고친 뒤 파일을 다시 선택해 주세요.'}</p>
      <div className="table-scroll"><table className="event-import-table">
        <thead><tr><th scope="col">줄</th><th scope="col">기간</th><th scope="col">제목</th><th scope="col">분류</th><th scope="col">대상</th><th scope="col">결과</th></tr></thead>
        <tbody>{preview.rows.map(({ row, status, title, event, errors }) => <tr key={row}>
          <td>{row}</td>
          <td>{event ? periodText(event) : '-'}</td>
          <td>{title || '-'} {event?.isSample && <span className="badge amber">예시</span>}</td>
          <td>{event ? eventCategories[event.category] : '-'}</td>
          <td>{event ? targetText(event) : '-'}</td>
          <td className={status === 'ERROR' ? 'form-error' : undefined}>{statuses[status]}
            {errors.map(text => <p key={text}>{text}</p>)}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="actions">
        <button type="button" className="button secondary" disabled={busy} onClick={reset}>취소</button>
        {preview.errorCount === 0 && preview.newCount > 0 &&
          <button type="button" className="button" disabled={busy} onClick={register}>{preview.newCount}건 등록</button>}
      </div>
    </>}
  </section>;
}
