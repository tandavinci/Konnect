'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Team } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';

export default function TeamsPage() {
  return (
    <RequireAuth what="see your teams">
      <Teams />
    </RequireAuth>
  );
}

function Teams() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setTeams(await api.getTeams());
    } catch (err) {
      setError(errorText(err, "Couldn't load your teams. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>Teams</h1>
          <p>Crews you have been accepted onto, each with its own group chat.</p>
        </div>
      </header>
      {loading ? (
        <SkeletonRows count={3} label="Loading teams" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : teams.length === 0 ? (
        <EmptyState
          title="No teams yet."
          help="A team forms when a producer accepts applicants on a crew call. Post a call or apply to one to get started."
          action={<Link href="/crewcalls"><button className="btn-primary">Browse crew calls</button></Link>}
        />
      ) : (
        <div className="row-list">
          {teams.map((t) => (
            <Link key={t.id} href={`/teams/${t.id}`} className="row">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'baseline' }}>
                <h3>{t.name}</h3>
                {t.my_role && <span className="tag">{t.my_role}</span>}
              </div>
              <p className="meta" style={{ marginTop: '2px' }}>
                <span>{Number(t.member_count || 0)} members</span>
                {t.last_message_at && <span>Last message {new Date(t.last_message_at).toLocaleDateString()}</span>}
              </p>
              {t.last_message && <p className="muted" style={{ marginTop: '8px', fontSize: '14px' }}>{t.last_message}</p>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
