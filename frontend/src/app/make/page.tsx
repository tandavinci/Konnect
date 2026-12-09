'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Team } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';

export default function MakePage() {
  return (
    <RequireAuth what="open Make">
      <MakeList />
    </RequireAuth>
  );
}

function MakeList() {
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
          <h1>Make</h1>
          <p>Channels, tasks, the shoot schedule, call sheets, files and calls for each team you are on.</p>
        </div>
      </header>
      {loading ? (
        <SkeletonRows count={3} label="Loading your teams" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : teams.length === 0 ? (
        <EmptyState
          title="No team to work in yet."
          help="Make opens once you are on a team. A team forms when a producer accepts applicants on a crew call."
          action={<Link href="/crewcalls"><button className="btn-primary">Browse crew calls</button></Link>}
        />
      ) : (
        <div className="row-list">
          {teams.map((t) => (
            <Link key={t.id} href={`/make/${t.id}`} className="row">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'baseline' }}>
                <h3>{t.name}</h3>
                {t.my_role && <span className="tag">{t.my_role}</span>}
              </div>
              <p className="meta" style={{ marginTop: '2px' }}><span>{Number(t.member_count || 0)} members</span></p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
