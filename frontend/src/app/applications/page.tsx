'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, CrewCallApplication } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { shortDate } from '@/lib/dates';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';

export default function ApplicationsPage() {
  return (
    <RequireAuth what="see your applications">
      <Applications />
    </RequireAuth>
  );
}

function Applications() {
  const [apps, setApps] = useState<CrewCallApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setApps(await api.getMyCrewCallApplications());
    } catch (err) {
      setError(errorText(err, "Couldn't load your applications. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>My applications</h1>
          <p>Calls you applied to and where each one stands.</p>
        </div>
        <Link href="/crewcalls"><button className="btn-secondary">Browse crew calls</button></Link>
      </header>
      {loading ? (
        <SkeletonRows count={3} label="Loading applications" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : apps.length === 0 ? (
        <EmptyState
          title="You haven't applied to anything yet."
          help="Open a crew call, add your day rate, and send it. Keep your availability current so calls find you."
          action={<Link href="/crewcalls"><button className="btn-primary">Browse crew calls</button></Link>}
        />
      ) : (
        <div className="row-list">
          {apps.map((a) => (
            <Link key={a.id} href={`/crewcalls/${a.crew_call_id}`} className="row">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'baseline' }}>
                <h3>{a.title}</h3>
                <span
                  className="badge"
                  style={a.status === 'accepted' ? { color: 'var(--success)', borderColor: 'var(--success)' } : a.status === 'rejected' ? { color: 'var(--error)', borderColor: 'var(--error)' } : undefined}
                >
                  {a.status}
                </span>
              </div>
              <p className="meta" style={{ marginTop: '2px' }}>
                {a.poster_name && <span>{a.poster_name}</span>}
                {a.start_date && a.end_date && <span>{shortDate(a.start_date)} to {shortDate(a.end_date)}</span>}
                {a.location_city && <span>{a.location_city}</span>}
                {a.day_rate && <span>{a.day_rate}/day</span>}
                {a.call_status && a.call_status !== 'OPEN' && <span>Call {a.call_status.toLowerCase()}</span>}
              </p>
              {a.note && <p className="muted" style={{ marginTop: '8px', fontSize: '14px' }}>{a.note}</p>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
