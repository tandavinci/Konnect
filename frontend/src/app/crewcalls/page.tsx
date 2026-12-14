'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, CrewCall } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { shortDate } from '@/lib/dates';
import { useAuth } from '@/context/AuthContext';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import CraftSelect, { useCrafts } from '@/components/CraftSelect';

export default function CrewCallsPage() {
  const { user } = useAuth();
  const { departments } = useCrafts();
  const [craftId, setCraftId] = useState<number | null>(null);
  const [cityDraft, setCityDraft] = useState('');
  const [city, setCity] = useState('');
  const [calls, setCalls] = useState<CrewCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params: Record<string, string> = { status: 'OPEN' };
      if (craftId) params.craft_id = String(craftId);
      if (city) params.city = city;
      const result = await api.getCrewCalls(params);
      setCalls(result.data || []);
    } catch (err) {
      setError(errorText(err, "Couldn't load crew calls. Try again."));
    } finally {
      setLoading(false);
    }
  }, [craftId, city]);

  useEffect(() => { load(); }, [load]);

  const filtered = craftId !== null || city !== '';

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>Crew calls</h1>
          <p>Short-notice calls from productions. Apply with your rate and a note.</p>
        </div>
        {user && (
          <div style={{ display: 'flex', gap: '12px' }}>
            <Link href="/applications"><button className="btn-secondary">My applications</button></Link>
            <Link href="/crewcalls/new"><button className="btn-primary">Post a crew call</button></Link>
          </div>
        )}
      </header>

      <form
        onSubmit={(e) => { e.preventDefault(); setCity(cityDraft.trim()); }}
        style={{ display: 'flex', gap: '14px', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '28px' }}
      >
        <div style={{ minWidth: '220px' }}>
          {departments ? (
            <CraftSelect id="f-craft" label="Craft" departments={departments} value={craftId} onChange={setCraftId} emptyLabel="Any craft" />
          ) : (
            <>
              <label htmlFor="f-craft" className="field-label">Craft</label>
              <select id="f-craft" disabled><option>Any craft</option></select>
            </>
          )}
        </div>
        <div style={{ minWidth: '200px' }}>
          <label htmlFor="f-city" className="field-label">City</label>
          <input id="f-city" data-search value={cityDraft} onChange={(e) => setCityDraft(e.target.value)} placeholder="Mumbai" maxLength={100} />
        </div>
        <button type="submit" className="btn-secondary">Filter</button>
        {filtered && (
          <button type="button" className="btn-link" onClick={() => { setCraftId(null); setCityDraft(''); setCity(''); }}>Clear filters</button>
        )}
      </form>

      {loading ? (
        <SkeletonRows count={4} label="Loading crew calls" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : calls.length === 0 ? (
        <EmptyState
          title={filtered ? 'No open calls match those filters.' : 'No open crew calls right now.'}
          help={filtered ? 'Widen the craft or city, or clear the filters.' : 'When a production needs crew on short notice, it shows up here.'}
          action={
            filtered ? (
              <button className="btn-secondary" onClick={() => { setCraftId(null); setCityDraft(''); setCity(''); }}>Clear filters</button>
            ) : user ? (
              <Link href="/crewcalls/new"><button className="btn-primary">Post a crew call</button></Link>
            ) : (
              <Link href="/auth/login"><button className="btn-primary">Log in to post one</button></Link>
            )
          }
        />
      ) : (
        <div className="row-list">
          {calls.map((c) => (
            <Link key={c.id} href={`/crewcalls/${c.id}`} className="row">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'baseline' }}>
                <h3>{c.title}</h3>
                <span className="tag">
                  {c.target_craft}
                  {c.urgency === 'urgent' && <strong style={{ color: 'var(--error)', marginLeft: '6px' }}>URGENT</strong>}
                </span>
              </div>
              <p className="meta" style={{ marginTop: '2px' }}>
                <span>{c.poster_name}</span>
                <span>{shortDate(c.start_date)} to {shortDate(c.end_date)}</span>
                {c.location_city && <span>{c.location_city}</span>}
                {c.day_rate && <span>{c.day_rate}/day</span>}
                {c.shift_hours && <span className="badge">{c.shift_hours}h day</span>}
                {c.project_type && <span className="badge">{c.project_type}</span>}
                <span>{Number(c.application_count || 0)} applications</span>
              </p>
              {c.required_skills?.length > 0 && (
                <p className="muted" style={{ marginTop: '8px', fontSize: '14px' }}>{c.required_skills.slice(0, 4).join(' · ')}</p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
