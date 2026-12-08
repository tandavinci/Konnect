'use client';
import { useEffect, useRef } from 'react';

/** Modal confirm. Esc or the backdrop cancels. Focus starts on Cancel so Enter never confirms by accident. */
export default function ConfirmDialog({
  title, body, confirmLabel, busy, onConfirm, onCancel, danger,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    returnRef.current = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => returnRef.current?.focus?.();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="cmd-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="cmd-panel card" role="dialog" aria-modal="true" aria-label={title}>
        <h2 style={{ marginBottom: '8px' }}>{title}</h2>
        <p className="muted" style={{ marginBottom: '20px' }}>{body}</p>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <button ref={cancelRef} type="button" className="btn-secondary" onClick={onCancel}>Keep it</button>
          <button
            type="button"
            className="btn-primary"
            style={danger ? { background: 'var(--error)' } : undefined}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working' : confirmLabel}
          </button>
          <span className="muted" style={{ fontSize: '12px', marginLeft: 'auto' }}><span className="kbd">Esc</span> to close</span>
        </div>
      </div>
    </div>
  );
}
