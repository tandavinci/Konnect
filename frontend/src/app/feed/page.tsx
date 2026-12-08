'use client';

import { useState, useEffect, useCallback } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import Link from 'next/link';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import InterestsNudge from '@/components/InterestsNudge';

interface FeedItem {
  id: string;
  full_name: string;
  total_raves: number;
  craft_name: string;
  department: string;
  bio: string;
  headshot_url: string | null;
  home_city: string;
  home_state: string;
  velocity_score: number;
}

export default function FeedPage() {
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.getRaveFeed(page);
      setFeed(result.data || []);
    } catch (err) {
      setError(errorText(err, "Couldn't load the feed. Try again."));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>Feed</h1>
          <p>Filmmakers whose work is getting Raves right now.</p>
        </div>
      </header>
      <InterestsNudge />

      {loading ? (
        <SkeletonRows count={5} label="Loading feed" />
      ) : error ? (
        <ErrorState message={error} onRetry={loadFeed} />
      ) : feed.length === 0 ? (
        <EmptyState
          title={page === 1 ? 'No raves yet.' : 'That is the end of the feed.'}
          help={page === 1 ? "Be the first to rave someone's work." : undefined}
          action={page > 1 ? <button className="btn-secondary" onClick={() => setPage(1)}>Back to first page</button> : undefined}
        />
      ) : (
        <div className="row-list">
          {feed.map((item) => (
            <Link key={item.id} href={`/profile/${item.id}`} className="row">
              <h3>{item.full_name}</h3>
              <p className="meta" style={{ marginTop: '2px' }}>
                {item.craft_name && <span>{item.craft_name}</span>}
                <span className="rave-count">{item.total_raves} Raves</span>
                {item.home_city && <span>{item.home_city}</span>}
              </p>
              {item.bio && (
                <p className="muted" style={{ marginTop: '8px', fontSize: '14px', maxWidth: '70ch' }}>
                  {item.bio.length > 140 ? `${item.bio.substring(0, 140)}…` : item.bio}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}

      {!error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginTop: '28px' }}>
          <button className="btn-secondary" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1 || loading}>Previous</button>
          <span className="muted">Page {page}</span>
          <button className="btn-secondary" onClick={() => setPage(page + 1)} disabled={loading || feed.length === 0}>Next</button>
        </div>
      )}
    </div>
  );
}
