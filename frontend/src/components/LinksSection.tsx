'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonBlock } from './Skeleton';
import ErrorState from './ErrorState';

interface Row { key: number; label: string; url: string }
const MAX_LINKS = 8;
let nextKey = 1;

/** Profile > Links. Up to 8 https links to work on IMDb, YouTube, Instagram or anywhere else. */
export default function LinksSection() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  function load() {
    setLoadError('');
    api.getMyLinks()
      .then((links) => setRows(links.map((l) => ({ key: nextKey++, label: l.label, url: l.url }))))
      .catch((err) => setLoadError(errorText(err, "Couldn't load your links. Try again.")));
  }
  useEffect(load, []);

  function update(key: number, patch: Partial<Row>) {
    setRows((r) => (r ? r.map((x) => (x.key === key ? { ...x, ...patch } : x)) : r));
  }

  async function save() {
    if (!rows) return;
    setSaving(true);
    setMessage('');
    setSaveError('');
    try {
      const saved = await api.setMyLinks(rows.filter((r) => r.label.trim() || r.url.trim()).map((r) => ({ label: r.label.trim(), url: r.url.trim() })));
      setRows(saved.map((l) => ({ key: nextKey++, label: l.label, url: l.url })));
      setMessage('Links saved.');
    } catch (err) {
      setSaveError(errorText(err, "Couldn't save your links. Check that each one is a full https:// address."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="links-heading">
      <h2 id="links-heading" style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>Links to your work</h2>
      <p className="muted" style={{ margin: '8px 0 14px', fontSize: '14px' }}>
        IMDb, YouTube, Instagram, Vimeo or any site. Up to {MAX_LINKS}. Full https:// addresses only.
      </p>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : rows === null ? (
        <div role="status" aria-label="Loading your links"><SkeletonBlock height={48} /></div>
      ) : (
        <div style={{ display: 'grid', gap: '12px' }}>
          {rows.length === 0 && <p className="muted">No links yet. Add your IMDb page or a showreel so people can see finished work.</p>}
          {rows.map((r, i) => (
            <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr auto', gap: '8px', alignItems: 'end' }}>
              <div>
                <label htmlFor={`link-label-${r.key}`} className="field-label">Name {i + 1}</label>
                <input id={`link-label-${r.key}`} value={r.label} onChange={(e) => update(r.key, { label: e.target.value })} maxLength={60} placeholder="Showreel" />
              </div>
              <div>
                <label htmlFor={`link-url-${r.key}`} className="field-label">Address</label>
                <input id={`link-url-${r.key}`} value={r.url} onChange={(e) => update(r.key, { url: e.target.value })} maxLength={500} placeholder="https://vimeo.com/..." inputMode="url" />
              </div>
              <button type="button" className="btn-secondary" aria-label={`Remove link ${i + 1}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>Remove</button>
            </div>
          ))}
          {saveError && <p role="alert" className="field-error">{saveError}</p>}
          {message && <p role="status" className="muted">{message}</p>}
          <div style={{ display: 'flex', gap: '12px' }}>
            <button type="button" className="btn-secondary" disabled={rows.length >= MAX_LINKS} onClick={() => setRows([...rows, { key: nextKey++, label: '', url: '' }])}>Add a link</button>
            <button type="button" className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving' : 'Save links'}</button>
          </div>
        </div>
      )}
    </section>
  );
}
