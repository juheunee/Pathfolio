import React from 'react';

// 선 굵기와 크기를 맞춘 아이콘. 24칸 기준 좌표
const paths = {
  home: 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z',
  roadmap: 'M8.5 18.5H16a3.25 3.25 0 0 0 0-6.5H8a3.25 3.25 0 0 1 0-6.5h7.5M3.5 18.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M15.5 5.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  calendar: 'M4 5.5h16V20H4zM4 10h16M8 3.5v4M16 3.5v4M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 16.8h.01M12 16.8h.01',
  flag: 'M5.5 21V4c4-2 8 2 13 0v9.5c-5 2-9-2-13 0',
  compass: 'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 1 0-17 0M15.5 8.5l-2 5-5 2 2-5z',
  book: 'M12 6.5C10 5 7 4.5 4 4.8v13.4c3-.3 6 .2 8 1.8 2-1.6 5-2.1 8-1.8V4.8c-3-.3-6 .2-8 1.7zM12 6.5V20',
  globe: 'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 1 0-17 0M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17',
  chat: 'M4 5h16v11.5h-8L7.5 20.5v-4H4zM8.5 9.3h7M8.5 12.3h4.5',
  info: 'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 1 0-17 0M12 11.2v5M12 7.8h.01',
  user: 'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 1 0-17 0M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6.5 18.4a6.2 6.2 0 0 1 11 0',
  check: 'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 1 0-17 0M8.2 12.3l2.6 2.6 5-5.4',
  up: 'M12 19.5V5M5.5 11.5L12 5l6.5 6.5',
  down: 'M12 4.5V19M5.5 12.5L12 19l6.5-6.5',
  pencil: 'M4 20l1-4.5L15.5 5l3.5 3.5L8.5 19zM13 7.5l3.5 3.5',
  trash: 'M4.5 7h15M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  search: 'M4 10.5a6.5 6.5 0 1 0 13 0 6.5 6.5 0 1 0-13 0M15.2 15.2L20 20',
};

export default function Icon({ name }) {
  return <svg className="icon" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
