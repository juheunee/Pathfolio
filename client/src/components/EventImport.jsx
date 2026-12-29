import React, { useRef, useState } from 'react';
import { eventCategories, importEvents, importSummary, targetText, termText } from '../adminSchedule.js';
import { periodText } from '../academicEvents.js';
import SharingDialog from './SharingDialog.jsx';

const statuses = { NEW: '등록 예정', DUPLICATE: '이미 있어 건너뜀', ERROR: '오류' };

// 학사일정 CSV 일괄 등록 창: 파일 선택 → 서버 검사 결과 미리보기 → 확인 후 등록
export default function EventImport({ auth, onClose, onImported }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function reset() {
    setFile(null);
    setPreview(null);
  }

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      if (e.status !== 401) setError(e.message);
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
    onImported(importSummary(await importEvents(auth, file.bytes)));
  });

  const failed = preview?.errorCount > 0;
  const ready = preview && !failed && preview.newCount > 0;
  // 오류가 있으면 고칠 줄부터 보이도록 위로 올림
  const rows = failed ? [...preview.rows].sort((a, b) => (b.status === 'ERROR') - (a.status === 'ERROR')) : preview?.rows;

  return <SharingDialog busy={busy} onClose={onClose}>
    <div className="event-import">
      <h2 id="sharing-title">CSV로 여러 일정 등록</h2>
      {!preview && <p>예시 파일을 Excel에서 채운 뒤 올려 주세요. 등록하기 전에 내용을 확인할 수 있습니다.</p>}
      {busy && <p role="status">{file ? '일정을 등록하는 중입니다.' : '파일을 확인하는 중입니다.'}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {file && preview && <>
        <p role="status"><strong>{file.name}</strong><br />
          {failed ? <span className="form-error">오류 {preview.errorCount}건을 고친 뒤 파일을 다시 선택해 주세요.</span>
            : !preview.newCount ? '모두 이미 등록된 일정입니다.'
            : `${preview.newCount}건을 등록합니다.` + (preview.duplicateCount ? ` 이미 있는 ${preview.duplicateCount}건은 건너뜁니다.` : '')}</p>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="파일 내용"><table className="event-import-table">
          <thead><tr>{['줄', '기간', '제목', '분류', '대상', '표시 학기', '결과'].map(text => <th scope="col" key={text}>{text}</th>)}</tr></thead>
          <tbody>{rows.map(({ row, status, title, event, errors }) => <tr key={row}>
            <td>{row}</td>
            <td>{event ? periodText(event) : '-'}</td>
            <td>{title || '-'} {event?.isSample && <span className="badge amber">예시</span>}</td>
            <td>{event ? eventCategories[event.category] : '-'}</td>
            <td>{event ? targetText(event) : '-'}</td>
            <td>{event ? termText(event) : '-'}</td>
            <td className={status === 'ERROR' ? 'form-error' : undefined}>{statuses[status]}
              {errors.map(text => <p key={text}>{text}</p>)}</td>
          </tr>)}</tbody>
        </table></div>
      </>}
      <div className="actions">
        {!ready && <a className="button secondary" href="/academic-events-template.csv" download="학사일정-예시.csv">예시 파일 받기</a>}
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>취소</button>
        <button type="button" className={'button' + (ready ? ' secondary' : '')} disabled={busy}
          onClick={() => input.current.click()}>파일 선택</button>
        {ready && <button type="button" className="button" disabled={busy} onClick={register}>{preview.newCount}건 등록</button>}
      </div>
      <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={choose} />
    </div>
  </SharingDialog>;
}
