'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import Link from 'next/link';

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
  const [page, setPage] = useState(1);

  useEffect(() => {
    loadFeed();
  }, [page]);

  async function loadFeed() {
    try {
      setLoading(true);
      const result = await api.getRaveFeed(page);
      setFeed(result.data || []);
    } catch (err) {
      console.error('Failed to load feed:', err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container" style={{ padding: '40px 20px' }}>
      <header style={{ marginBottom: '32px' }}>
        <h1>Rave Feed</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Trending filmmakers by Rave velocity</p>
      </header>

      {loading ? (
        <p>Loading feed...</p>
      ) : (
        <div style={{ display: 'grid', gap: '16px' }}>
          {feed.map((item) => (
            <Link key={item.id} href={`/profile/${item.id}`} style={{ textDecoration: 'none' }}>
              <div className="card" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'var(--surface-light)', flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <h3>{item.full_name}</h3>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                    {item.craft_name && <span className="badge">{item.craft_name}</span>}
                    <span className="badge badge-rave">{item.total_raves} Raves</span>
                    {item.home_city && <span className="badge">{item.home_city}</span>}
                  </div>
                  {item.bio && <p style={{ color: 'var(--text-secondary)', marginTop: '8px', fontSize: '14px' }}>{item.bio.substring(0, 120)}...</p>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', marginTop: '32px' }}>
        <button className="btn-secondary" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}>Previous</button>
        <span style={{ alignSelf: 'center', color: 'var(--text-secondary)' }}>Page {page}</span>
        <button className="btn-secondary" onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}
