import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import SharingDialog from './SharingDialog.jsx';
import Tip from './Tip.jsx';
import './reportRules.css';

// 신고와 이용 정지 안내 버튼과 창. 신고 창 안에서도 열리도록 창은 문서 맨 바깥에 표시
export default function ReportRules() {
  const [open, setOpen] = useState(false);
  return <>
    <Tip text="신고와 이용 정지 안내"><button type="button" className="icon-button" aria-label="신고와 이용 정지 안내"
      aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="info" /></button></Tip>
    {open && createPortal(<RulesDialog onClose={() => setOpen(false)} />, document.body)}
  </>;
}

export function RulesDialog({ onClose }) {
  return <SharingDialog labelId="rules-title" className="report-rules" onClose={onClose}>
    <div className="split">
      <h2 id="rules-title">신고와 이용 정지 안내</h2>
      <button type="button" className="button secondary" onClick={onClose}>닫기</button>
    </div>
    <p>신고가 모인 글과 댓글은 숨겨지고, 여러 번 숨겨지면 한동안 글과 댓글을 쓸 수 없어요.</p>

    <h3>신고하면 어떻게 되나요?</h3>
    <ul>
      <li>서로 다른 <strong>5명</strong>이 신고한 글이나 댓글은 자동으로 숨겨져요.</li>
      <li>5명이 되기 전에도 관리자가 확인하고 숨길 수 있어요.</li>
      <li>누가 신고했는지는 작성자에게 알리지 않아요.</li>
      <li>신고는 하루에 10번까지 할 수 있어요.</li>
    </ul>

    <h3>내 글이 잘못 숨겨졌다면 어떻게 하나요?</h3>
    <p>관리자에게 이유를 설명하고 다시 보이게 해 달라고 요청할 수 있어요.</p>
    <ul>
      <li>숨겨진 때부터 <strong>7일 안에</strong> 커뮤니티 맨 위 안내나 마이페이지에서 ‘소명 요청’ 버튼을 눌러 주세요.</li>
      <li>숨겨질 때마다 한 번만 보낼 수 있어요.</li>
      <li>관리자가 받아들이면 글이 다시 보여요.</li>
    </ul>

    <h3>이용 정지는 며칠 동안인가요?</h3>
    <table>
      <thead><tr><th scope="col">숨겨진 횟수</th><th scope="col">이용 정지</th></tr></thead>
      <tbody>
        <tr><td>1회</td><td>경고만 받아요</td></tr>
        <tr><td>2회</td><td>3일</td></tr>
        <tr><td>3회</td><td>7일</td></tr>
        <tr><td>4회부터</td><td>30일</td></tr>
      </tbody>
    </table>
    <p>정지 중에는 글과 댓글을 쓰거나 고칠 수 없어요. 읽기, 삭제, 신고, 소명은 할 수 있어요.</p>

    <h3>숨겨진 횟수는 언제 올라가나요?</h3>
    <table>
      <thead><tr><th scope="col">숨겨진 이유</th><th scope="col">횟수가 올라가는 때</th></tr></thead>
      <tbody>
        <tr><td>관리자가 숨김</td><td>숨긴 즉시</td></tr>
        <tr><td>자동 숨김, 7일 안에 소명하지 않음</td><td>7일이 지났을 때</td></tr>
        <tr><td>자동 숨김, 소명이 받아들여지지 않음</td><td>결과가 나왔을 때</td></tr>
      </tbody>
    </table>
    <p>1년이 지난 횟수는 세지 않아요.</p>
  </SharingDialog>;
}
