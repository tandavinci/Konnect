'use client';
import { useEffect, useState } from 'react';
import { api, CrewPackage, PACKAGE_TIERS } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useToast } from './Toast';
import { SkeletonRows } from './Skeleton';
import ErrorState from './ErrorState';

/** Public profile > Crew packages, with an invite button for signed-in people other than the owner. */
export default function ProfilePackages({ userId, canInvite }: { userId: string; canInvite: boolean }) {
  const toast = useToast();
  const [items, setItems] = useState<CrewPackage[] | null>(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);

  function load() {
    setError('');
    api.getUserPackages(userId).then(setItems).catch((err) => setError(errorText(err, "Couldn't load packages. Try again.")));
  }
  useEffect(load, [userId]);

  async function invite(p: CrewPackage) {
    setBusy(p.id);
    try {
      await api.invitePackage(p.id);
      setSent((s) => new Set(s).add(p.id));
      toast('Invite sent.');
    } catch (err) {
      toast(errorText(err, "Couldn't send the invite. Try again."));
    } finally {
      setBusy(null);
    }
  }

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (items === null) return <SkeletonRows count={2} label="Loading packages" />;
  if (items.length === 0) return <p className="muted">No packages published.</p>;
  return (
    <div className="row-list" data-testid="profile-packages">
      {items.map((p) => (
        <div key={p.id} className="row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', gap: '12px' }}>
          <div>
            <p style={{ fontWeight: 500 }}>{PACKAGE_TIERS.find((t) => t.value === p.tier_type)?.label}: {p.title}</p>
            <p className="muted" style={{ fontSize: '13px' }}>
              {p.day_rate}/day · {p.shift_hours}h{p.gear_included.length ? ` · ${p.gear_included.join(', ')}` : ''}{p.deliverables ? ` · ${p.deliverables}` : ''}
            </p>
          </div>
          {canInvite && (
            <button type="button" className="btn-secondary" disabled={busy === p.id || sent.has(p.id)} onClick={() => invite(p)}>
              {sent.has(p.id) ? 'Invited' : 'Invite'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
