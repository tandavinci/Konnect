'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import InterestChips from './InterestChips';
import { SkeletonBlock } from './Skeleton';
import ErrorState from './ErrorState';

/** Profile > Interests. Same chips as the first-login picker. */
export default function InterestsSection() {
  const { refreshUser } = useAuth();
  const [selected, setSelected] = useState<number[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  function load() {
    setLoadError('');
    api.getMyInterests().then((mine) => setSelected(mine.map((i) => i.id))).catch((err) => setLoadError(errorText(err, "Couldn't load your interests. Try again.")));
  }
  useEffect(load, []);

  async function save() {
    if (!selected) return;
    setSaving(true);
    setMessage('');
    setSaveError('');
    try {
      await api.setMyInterests(selected);
      await refreshUser();
      setMessage('Interests saved. Your feed will use them from the next refresh.');
    } catch (err) {
      setSaveError(errorText(err, "Couldn't save your interests. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="interests-heading">
      <h2 id="interests-heading" style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>Interests</h2>
      <p className="muted" style={{ margin: '8px 0 14px', fontSize: '14px' }}>
        Pick 3 to 10. The feed leads with posts, people and calls that match these.
      </p>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : selected === null ? (
        <div role="status" aria-label="Loading your interests"><SkeletonBlock height={64} /></div>
      ) : (
        <div style={{ display: 'grid', gap: '14px' }}>
          <InterestChips selected={selected} onChange={setSelected} />
          {saveError && <p role="alert" className="field-error">{saveError}</p>}
          {message && <p role="status" className="muted">{message}</p>}
          <div><button type="button" className="btn-primary" disabled={saving || selected.length < 3} onClick={save}>{saving ? 'Saving' : 'Save interests'}</button></div>
        </div>
      )}
    </section>
  );
}
