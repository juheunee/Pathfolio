import React, { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { searchScreens } from '../screenSearch.js';
import Icon from './Icon.jsx';

// 상단 화면 검색: 입력하면 맞는 화면 목록이 열리고, 누르거나 Enter 로 이동한다.
export default function ScreenSearch({ role }) {
  const navigate = useNavigate();
  const id = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const results = searchScreens(query, role);
  const shown = open && query.trim() !== '';

  const go = screen => {
    if (!screen) return;
    setQuery('');
    setOpen(false);
    navigate(screen.to);
  };
  const onKeyDown = e => {
    // 한글을 조합하는 중의 Enter 는 글자 확정용이라 이동하지 않음(이동 뒤 검색칸에 글자가 남는 문제)
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[active] ?? results[0]); }
    else if (e.key === 'Escape') { setQuery(''); setOpen(false); }
  };

  return <div className="screen-search" role="search">
    <label htmlFor={id + 'input'} className="sr-only">화면 검색</label>
    <Icon name="search" />
    <input id={id + 'input'} type="search" value={query} placeholder="화면 검색 (예: 트랙 비교)" autoComplete="off"
      role="combobox" aria-expanded={shown} aria-controls={id + 'list'} aria-autocomplete="list"
      aria-activedescendant={shown && results.length ? `${id}opt${active}` : undefined}
      onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true); }}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
    {shown && <ul id={id + 'list'} role="listbox" aria-label="검색 결과">
      {results.length === 0
        ? <li className="screen-search-empty" role="option" aria-disabled="true" aria-selected="false">맞는 화면이 없어요</li>
        : results.map((screen, i) => <li key={screen.to} id={`${id}opt${i}`} role="option" aria-selected={i === active}
            onMouseDown={e => { e.preventDefault(); go(screen); }} onMouseEnter={() => setActive(i)}>
            <strong>{screen.label}</strong>{screen.group && <small>{screen.group}</small>}
          </li>)}
    </ul>}
  </div>;
}
