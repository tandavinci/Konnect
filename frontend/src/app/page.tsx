'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonBlock, SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';

interface FeedItem {
  id: string;
  full_name: string;
  total_raves: number;
  craft_name: string;
  home_city: string;
}

interface Job {
  id: string;
  title: string;
  target_craft: string;
  poster_name: string;
  comment_count: number;
}

export default function HomePage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="container page" role="status" aria-label="Loading">
        <SkeletonBlock width="40%" height={36} />
        <div style={{ marginTop: '32px' }}><SkeletonRows count={3} /></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container page" style={{ maxWidth: '720px' }}>
        <h1 style={{ fontSize: '3rem', marginBottom: '20px' }}>
          Find crew, post a job, fill a gap on set tomorrow.
        </h1>
        <p className="muted" style={{ fontSize: '1.1rem', marginBottom: '36px' }}>
          Konnect lists filmmakers across all 24 crafts, from gaffers to colorists. Crew earn Raves from people they
          have worked with, and job posters pick from public pitches.
        </p>
        <div style={{ display: 'flex', gap: '12px' }}>
          <Link href="/auth/register"><button className="btn-primary" style={{ padding: '12px 28px' }}>Create an account</button></Link>
          <Link href="/auth/login"><button className="btn-secondary" style={{ padding: '12px 28px' }}>Log in</button></Link>
        </div>
      </div>
    );
  }

  return <Dashboard name={user.full_name} raves={user.total_raves} craft={user.primary_craft} />;
}

function Dashboard({ name, raves, craft }: { name: string; raves: number; craft?: string }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [jobsRes, feedRes] = await Promise.all([api.getJobs({ status: 'OPEN' }), api.getRaveFeed(1)]);
      setJobs((jobsRes.data || []).slice(0, 4));
      setFeed((feedRes.data || []).slice(0, 4));
    } catch (err) {
      setError(errorText(err, "Couldn't load your dashboard. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>{name}</h1>
          <p className="meta" style={{ marginTop: '8px' }}>
            <span className="rave-count">{raves} Raves</span>
            {craft && <span>{craft}</span>}
          </p>
        </div>
        <Link href="/jobs?new=1"><button className="btn-primary">Post a job</button></Link>
      </header>

      {loading ? (
        <SkeletonRows count={4} label="Loading your dashboard" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '40px' }}>
          <section>
            <h2 style={{ marginBottom: '12px' }}>Open jobs</h2>
            {jobs.length === 0 ? (
              <EmptyState title="No open jobs right now." help="Post one and crew can pitch in the comments." />
            ) : (
              <div className="row-list">
                {jobs.map((job) => (
                  <Link key={job.id} href={`/jobs/${job.id}`} className="row">
                    <strong>{job.title}</strong>
                    <p className="meta">
                      <span>{job.target_craft}</span>
                      <span>{job.poster_name}</span>
                      <span>{job.comment_count} pitches</span>
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
          <section>
            <h2 style={{ marginBottom: '12px' }}>Latest raves</h2>
            {feed.length === 0 ? (
              <EmptyState title="No raves yet." help="Rave someone whose work you admire." />
            ) : (
              <div className="row-list">
                {feed.map((item) => (
                  <Link key={item.id} href={`/profile/${item.id}`} className="row">
                    <strong>{item.full_name}</strong>
                    <p className="meta">
                      {item.craft_name && <span>{item.craft_name}</span>}
                      <span className="rave-count">{item.total_raves} Raves</span>
                      {item.home_city && <span>{item.home_city}</span>}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
