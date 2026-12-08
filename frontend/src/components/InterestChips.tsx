'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, Interest } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonBlock } from './Skeleton';
import ErrorState from './ErrorState';

const GROUPS: { kind: Interest['kind']; title: string }[] = [
  { kind: 'craft', title: 'Crafts' },
  { kind: 'genre', title: 'Genres and formats' },
  { kind: 'topic', title: 'Topics' },
];

/** Loads the interest list once. Shared by the picker and the post composer. */
export function useInterests() {
  const [interests, setInterests] = useState<Interest[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setInterests(await api.getInterests());
    } catch (err) {
      setError(errorText(err, "Couldn't load the interest list. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { interests, loading, error, reload: load };
}

export default function InterestChips({
  selected, onChange, max = 10, groups,
}: {
  selected: number[];
  onChange: (ids: number[]) => void;
  max?: number;
  /** Limit to some kinds, for example the composer shows genres and topics only. */
  groups?: Interest['kind'][];
}) {
  const { interests, loading, error, reload } = useInterests();

  if (loading) {
    return (
      <div role="status" aria-label="Loading interests" style={{ display: 'grid', gap: '10px' }}>
        <SkeletonBlock width="30%" height={14} />
        <SkeletonBlock height={32} />
        <SkeletonBlock height={32} />
      </div>
    );
  }
  if (error || !interests) return <ErrorState message={error || "Couldn't load the interest list. Try again."} onRetry={reload} />;

  const atMax = selected.length >= max;
  function toggle(id: number) {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else if (!atMax) onChange([...selected, id]);
  }

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {GROUPS.filter((g) => !groups || groups.includes(g.kind)).map((g) => (
        <fieldset key={g.kind} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label" style={{ marginBottom: '8px' }}>{g.title}</legend>
          <div className="chip-group">
            {interests.filter((i) => i.kind === g.kind).map((i) => {
              const on = selected.includes(i.id);
              return (
                <button
                  key={i.id}
                  type="button"
                  className="chip"
                  aria-pressed={on}
                  disabled={!on && atMax}
                  onClick={() => toggle(i.id)}
                >
                  {i.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <p className="muted" style={{ fontSize: '13px' }} role="status">{selected.length} of {max} picked</p>
    </div>
  );
}
