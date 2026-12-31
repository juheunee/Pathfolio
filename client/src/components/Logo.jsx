import React from 'react';

// 서비스 로고. 1트랙과 2트랙을 뜻하는 나란한 두 줄이 첫 글자 P를 이룸
export default function Logo() {
  return <svg className="logo" viewBox="0 -80 400 81" role="img" aria-label="Pathfolio" fill="none">
    <path stroke="var(--blue)" strokeWidth="8" d="M4 0V-58a16 16 0 0 1 16-16H31a23.5 23.5 0 0 1 0 47H27" />
    <path stroke="#3f9be8" strokeWidth="8" d="M16 0V-54a8 8 0 0 1 8-8H31a11.5 11.5 0 0 1 0 23H27" />
    {/* 글자 a, t, h, f, o, l, i, o. 가로획은 같은 굵기로 보이도록 조금 얇게 그림 */}
    <g stroke="currentColor" strokeWidth="12.4">
      <path d="M112.4-52V0M137.3-67v47.8q0 13 12 13h4M164.3-78V0M164.3-28.8a17 17 0 0 1 34 0V0M223.2 0v-55.8q0-18 17-18h4M309.3-78V0M332.7-52V0" />
      <circle cx="91.8" cy="-26" r="20.6" />
      <circle cx="268.8" cy="-26" r="20.6" />
      <circle cx="373.2" cy="-26" r="20.6" />
      <path strokeWidth="11" d="M124.1-46.5h26M210-46.5h27" />
    </g>
    <circle cx="332.7" cy="-70.4" r="8" fill="currentColor" />
  </svg>;
}
