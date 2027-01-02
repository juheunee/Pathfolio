import React, { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { searchScreens } from '../screenSearch.js';
import Icon from './Icon.jsx';

// 상단 화면 검색: 입력하면 맞는 화면 목록이 열리고, 누르거나 Enter 로 이동한다.
export default function ScreenSearch({ profile }) {
  const id = useId();
  const list = useRef(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const results = searchScreens(query, profile);
  const shown = open && query.trim() !== '';

  const clear = () => { setQuery(''); setOpen(false); };
  const onKeyDown = e => {
    // 한글을 조합하는 중의 Enter 는 글자 확정용이라 이동하지 않음(이동 뒤 검색칸에 글자가 남는 문제)
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); list.current?.querySelector('[aria-selected="true"]')?.click(); }
    else if (e.key === 'Escape') clear();
  };

  return <div className="screen-search" role="search">
    <label htmlFor={id + 'input'} className="sr-only">화면 검색</label>
    <Icon name="search" />
    <input id={id + 'input'} type="search" value={query} placeholder={`화면 검색 (예: ${profile.role === 'ADMIN' ? '신고 관리' : '트랙 비교'})`} autoComplete="off"
      role="combobox" aria-expanded={shown} aria-controls={id + 'list'} aria-autocomplete="list"
      aria-activedescendant={shown && results.length ? `${id}opt${active}` : undefined}
      onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true); }}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
    {shown && <ul ref={list} id={id + 'list'} role="listbox" aria-label="검색 결과">
      {results.length === 0
        ? <li className="screen-search-empty" role="option" aria-disabled="true" aria-selected="false">맞는 화면이 없어요</li>
        // 링크로 이동해야 글쓰기 화면의 "저장하지 않은 내용" 확인 창이 표시됨. 누를 때 검색칸의 초점을 유지해 목록이 먼저 닫히지 않게 함
        : results.map((screen, i) => <li key={screen.to} role="none"><Link to={screen.to} id={`${id}opt${i}`} role="option" tabIndex={-1}
            aria-selected={i === active} onMouseDown={e => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={clear}>
            <strong>{screen.label}</strong>{screen.group && <small>{screen.group}</small>}
          </Link></li>)}
    </ul>}
  </div>;
}
