import React, { useEffect, useRef } from 'react';
import './sharing.css';

export default function SharingDialog({ children, busy, onClose, labelId = 'sharing-title', className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={ref} className={('item-dialog sharing-dialog ' + className).trim()} aria-labelledby={labelId}
    onCancel={e => {
      // React는 위에 겹쳐 연 창의 취소 이벤트도 전달해, Esc 한 번에 창이 모두 닫히지 않도록 제외
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      if (!busy) onClose();
    }}>
    {children}
  </dialog>;
}
