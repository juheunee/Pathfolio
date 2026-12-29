import React, { cloneElement, isValidElement, useId, useLayoutEffect, useRef, useState } from 'react';
import './tip.css';

// 마우스를 올리거나 키보드로 옮겨 가면 뜨는 짧은 설명. 버튼을 넣으면 그대로, 글자를 넣으면 점선 밑줄로 표시
export default function Tip({ text, children }) {
  const id = useId();
  const anchor = useRef(null);
  const box = useRef(null);
  const [open, setOpen] = useState(false);

  // 가로 스크롤 표와 창 안에서도 잘리지 않도록 브라우저의 맨 위 층(popover)에 표시
  useLayoutEffect(() => {
    if (!open) return;
    const tip = box.current;
    tip.showPopover();
    const at = anchor.current.getBoundingClientRect();
    const left = at.left + (at.width - tip.offsetWidth) / 2;
    tip.style.left = Math.max(8, Math.min(left, document.documentElement.clientWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = (at.bottom + tip.offsetHeight > innerHeight ? at.top - tip.offsetHeight : at.bottom) + 'px';
    const close = e => { if (e.type === 'scroll' || e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', close, true);
      tip.hidePopover();
    };
  }, [open]);

  const button = isValidElement(children);
  return <span ref={anchor} className="tip-anchor" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
    onFocus={e => { if (e.target.matches(':focus-visible')) setOpen(true); }} onBlur={() => setOpen(false)}
    onClick={() => { if (button) setOpen(false); }}>
    {button ? cloneElement(children, { 'aria-describedby': id })
      : <button type="button" className="tip-term" aria-describedby={id}>{children}</button>}
    <span ref={box} id={id} role="tooltip" popover="manual" className="tip"><span>{text}</span></span>
  </span>;
}
