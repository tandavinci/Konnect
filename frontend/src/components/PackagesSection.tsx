'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, CrewPackage, PackageTier, PACKAGE_TIERS } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonRows } from './Skeleton';
import ErrorState from './ErrorState';

const tierLabel = (t: PackageTier) => PACKAGE_TIERS.find((x) => x.value === t)?.label ?? t;

/** Profile > Crew packages. Up to three rate-card tiers: Crew Only, Crew + Core Kit, Full Turnkey Unit. */
export default function PackagesSection() {
  const [items, setItems] = useState<CrewPackage[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [tier, setTier] = useState<PackageTier>('crew_only');
  const [title, setTitle] = useState('');
  const [rate, setRate] = useState('');
  const [shift, setShift] = useState<8 | 12>(12);
  const [gear, setGear] = useState('');
  const [deliverables, setDeliverables] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoadError('');
    api.getMyPackages().then(setItems).catch((err) => setLoadError(errorText(err, "Couldn't load your packages. Try again.")));
  }, []);
  useEffect(load, [load]);

  const taken = new Set((items ?? []).map((p) => p.tier_type));
  const free = PACKAGE_TIERS.filter((t) => !taken.has(t.value));
  useEffect(() => { if (editing === null && free.length && !free.some((f) => f.value === tier)) setTier(free[0].value); }, [editing, free, tier]);

  function reset(nextFree?: PackageTier) {
    setEditing(null); setTitle(''); setRate(''); setShift(12); setGear(''); setDeliverables('');
    if (nextFree) setTier(nextFree);
  }
  function startEdit(p: CrewPackage) {
    setEditing(p.id); setTier(p.tier_type); setTitle(p.title); setRate(String(p.day_rate)); setShift(p.shift_hours);
    setGear(p.gear_included.join(', ')); setDeliverables(p.deliverables ?? '');
  }

  const rateNum = Number(rate);
  const valid = title.trim().length >= 2 && Number.isInteger(rateNum) && rateNum > 0 && (editing !== null || free.some((f) => f.value === tier));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setActionError('');
    const gear_included = gear.split(',').map((g) => g.trim()).filter(Boolean);
    try {
      if (editing) {
        await api.updatePackage(editing, { title: title.trim(), day_rate: rateNum, shift_hours: shift, gear_included, deliverables: deliverables.trim() });
      } else {
        await api.createPackage({ title: title.trim(), tier_type: tier, day_rate: rateNum, shift_hours: shift, gear_included, deliverables: deliverables.trim() || undefined });
      }
      const list = await api.getMyPackages();
      setItems(list);
      const left = PACKAGE_TIERS.find((t) => !list.some((p) => p.tier_type === t.value));
      reset(left?.value);
    } catch (err) {
      setActionError(errorText(err, "Couldn't save that package. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: CrewPackage) {
    setActionError('');
    try {
      await api.deletePackage(p.id);
      const list = await api.getMyPackages();
      setItems(list);
      if (editing === p.id) reset();
    } catch (err) {
      setActionError(errorText(err, "Couldn't remove that package. Try again."));
    }
  }

  const showForm = editing !== null || free.length > 0;

  return (
    <section aria-labelledby="packages-heading" data-testid="packages-section">
      <h2 id="packages-heading" style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>Crew packages</h2>
      <p className="muted" style={{ margin: '8px 0 14px', fontSize: '14px' }}>
        Publish up to three day-rate tiers. Producers can filter nearby crew by tier and invite you to one.
      </p>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : items === null ? (
        <SkeletonRows count={2} label="Loading your packages" />
      ) : (
        <div style={{ display: 'grid', gap: '16px' }}>
          {actionError && <p role="alert" className="field-error">{actionError}</p>}
          {items.length === 0 ? (
            <p className="muted">No packages yet. Start with Crew Only, then add the kit you bring and a full unit if you run one.</p>
          ) : (
            <div className="row-list">
              {items.map((p) => (
                <div key={p.id} className="row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', gap: '12px' }}>
                  <div>
                    <p style={{ fontWeight: 500 }}>{tierLabel(p.tier_type)}: {p.title}</p>
                    <p className="muted" style={{ fontSize: '13px' }}>
                      {p.day_rate}/day · {p.shift_hours}h{p.gear_included.length ? ` · ${p.gear_included.join(', ')}` : ''}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '12px' }}>
                    <button type="button" className="btn-link" aria-label={`Edit ${tierLabel(p.tier_type)}`} onClick={() => startEdit(p)}>Edit</button>
                    <button type="button" className="btn-link" aria-label={`Remove ${tierLabel(p.tier_type)}`} onClick={() => remove(p)}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {showForm ? (
            <form onSubmit={submit} style={{ display: 'grid', gap: '12px' }}>
              {editing === null && (
                <div className="segmented" role="group" aria-label="Package tier">
                  {free.map((t) => (
                    <button key={t.value} type="button" aria-pressed={tier === t.value} onClick={() => setTier(t.value)}>{t.label}</button>
                  ))}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="pk-title" className="field-label">Package name</label>
                  <input id="pk-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="DOP with RED Komodo and primes" />
                </div>
                <div>
                  <label htmlFor="pk-rate" className="field-label">Day rate</label>
                  <input id="pk-rate" value={rate} onChange={(e) => setRate(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={8} placeholder="25000" />
                </div>
              </div>
              <div className="segmented" role="group" aria-label="Shift length">
                <button type="button" aria-pressed={shift === 8} onClick={() => setShift(8)}>8h shift</button>
                <button type="button" aria-pressed={shift === 12} onClick={() => setShift(12)}>12h shift</button>
              </div>
              <div>
                <label htmlFor="pk-gear" className="field-label">Gear included (comma separated)</label>
                <input id="pk-gear" value={gear} onChange={(e) => setGear(e.target.value)} placeholder="RED Komodo, Cooke S4/i set" />
              </div>
              <div>
                <label htmlFor="pk-deliv" className="field-label">Deliverables (optional)</label>
                <input id="pk-deliv" value={deliverables} onChange={(e) => setDeliverables(e.target.value)} maxLength={1000} placeholder="Rushes on SSD each night" />
              </div>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button type="submit" className="btn-primary" disabled={!valid || busy}>{editing ? 'Save package' : 'Add package'}</button>
                {editing && <button type="button" className="btn-secondary" onClick={() => reset(free[0]?.value)}>Cancel</button>}
              </div>
            </form>
          ) : (
            <p className="muted" style={{ fontSize: '14px' }}>All three tiers are published. Edit or remove one to change it.</p>
          )}
        </div>
      )}
    </section>
  );
}
