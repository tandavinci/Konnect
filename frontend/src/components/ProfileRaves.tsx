'use client';
import { useEffect, useState } from 'react';
import { api, RaveRow } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonRows } from './Skeleton';
import ErrorState from './ErrorState';

/** Public profile > Raves received. A "Verified Shoot" label marks Raves between people who wrapped a shoot day on the same team. */
export default function ProfileRaves({ userId }: { userId: string }) {
  const [rows, setRows] = useState<RaveRow[] | null>(null);
  const [error, setError] = useState('');

  function load() {
    setError('');
    api.getUserRaves(userId)
      .then((res: { data: RaveRow[] }) => setRows(res.data))
      .catch((err) => setError(errorText(err, "Couldn't load Raves. Try again.")));
  }
  useEffect(load, [userId]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (rows === null) return <SkeletonRows count={2} label="Loading Raves" />;
  if (rows.length === 0) return <p className="muted">No Raves yet. A Rave from someone you worked with shows here.</p>;
  return (
    <div className="row-list" data-testid="profile-raves">
      {rows.map((r) => (
        <div key={r.id} className="row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', gap: '12px' }}>
          <div>
            <p style={{ fontWeight: 500 }}>{r.giver_name ?? 'Someone'}</p>
            <p className="muted" style={{ fontSize: '13px' }}>{[r.giver_craft, new Date(r.created_at).toLocaleDateString()].filter(Boolean).join(' · ')}</p>
          </div>
          {r.verified_shoot && <span className="badge" data-testid="verified-shoot-badge" title="Both of you were on the same team for a wrapped shoot day">Verified Shoot</span>}
        </div>
      ))}
    </div>
  );
}
