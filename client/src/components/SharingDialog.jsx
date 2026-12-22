import React, { useEffect, useRef } from 'react';
import './sharing.css';

export default function SharingDialog({ children, busy, onClose }) {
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
  return <dialog ref={ref} className="item-dialog sharing-dialog" aria-labelledby="sharing-title"
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    {children}
  </dialog>;
}
