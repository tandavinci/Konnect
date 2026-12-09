'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from '@/lib/errors';
import type { TeamMember } from '@/lib/api';

export interface MakeContext {
  teamId: string;
  userId: string;
  ownerId: string;
  members: TeamMember[];
  /** Bumps whenever the server says something in this team changed. */
  tick: number;
}

/** Load data now and again whenever `tick` changes (a make_event arrived). Keeps showing old data during a quiet refresh. */
export function useLoad<T>(fetcher: () => Promise<T>, tick: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const ref = useRef(fetcher);
  ref.current = fetcher;
  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      setData(await ref.current());
    } catch (err) {
      setError(errorText(err, "Couldn't load this. Try again."));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    reload(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  return { data, loading, error, reload, setData };
}

/** Modal form. Esc or the backdrop closes it, focus starts on the first field. */
export function FormDialog({
  title, onClose, onSubmit, submitLabel, busy, error, children,
}: {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  busy?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLFormElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    returnRef.current = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
    return () => returnRef.current?.focus?.();
  }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="cmd-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form
        ref={panelRef}
        className="dialog-panel make-form"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
      >
        <h2>{title}</h2>
        {children}
        {error && <p role="alert" className="field-error">{error}</p>}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving' : submitLabel}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <span className="muted" style={{ fontSize: '12px', marginLeft: 'auto' }}><span className="kbd">Esc</span> to close</span>
        </div>
      </form>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'block' }}>
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

export function SkeletonList({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" aria-label={label} style={{ display: 'grid', gap: '14px' }}>
      {[70, 55, 62, 40].map((w, i) => <div key={i} className="skeleton" style={{ width: `${w}%`, height: 16 }} aria-hidden="true" />)}
    </div>
  );
}

/** "06:30:00" -> "06:30" */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '');

export function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
