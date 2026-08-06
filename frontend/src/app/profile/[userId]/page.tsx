'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';

interface Profile {
  id: string;
  full_name: string;
  account_tier: number;
  total_raves: number;
  bio: string | null;
  portfolio_urls: any[];
  headshot_url: string | null;
  primary_craft: string | null;
  primary_department: string | null;
  secondary_craft: string | null;
  home_city: string | null;
  home_state: string | null;
  created_at: string;
}

export default function UserProfilePage() {
  const params = useParams();
  const userId = params.userId as string;
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasRaved, setHasRaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [raving, setRaving] = useState(false);

  useEffect(() => {
    loadProfile();
    if (user) checkRaveStatus();
  }, [userId, user]);

  async function loadProfile() {
    try {
      const data = await api.getProfile(userId);
      setProfile(data);
    } catch (err) {
      console.error('Failed to load profile:', err);
    } finally {
      setLoading(false);
    }
  }

  async function checkRaveStatus() {
    try {
      const res = await api.request(`/raves/check/${userId}`);
      setHasRaved(res.hasRaved);
    } catch {
      // Not logged in or other error
    }
  }

  async function handleRave() {
    setRaving(true);
    try {
      if (hasRaved) {
        await api.revokeRave(userId);
        setHasRaved(false);
        if (profile) setProfile({ ...profile, total_raves: profile.total_raves - 1 });
      } else {
        await api.giveRave(userId);
        setHasRaved(true);
        if (profile) setProfile({ ...profile, total_raves: profile.total_raves + 1 });
      }
    } catch (err: any) {
      alert(err.message || 'Action failed');
    } finally {
      setRaving(false);
    }
  }

  if (loading) return <div className="container" style={{ padding: '60px 20px' }}>Loading...</div>;
  if (!profile) return <div className="container" style={{ padding: '60px 20px' }}>Profile not found.</div>;

  return (
    <div className="container" style={{ padding: '40px 20px', maxWidth: '700px' }}>
      <Link href="/feed" style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Back to Feed</Link>

      <div className="card" style={{ marginTop: '16px' }}>
        <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
          <div style={{ width: '100px', height: '100px', borderRadius: '50%', background: 'var(--surface-light)', flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: '1.5rem' }}>{profile.full_name}</h1>
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
              {profile.primary_craft && <span className="badge">{profile.primary_craft}</span>}
              {profile.secondary_craft && <span className="badge">{profile.secondary_craft}</span>}
              <span className="badge badge-rave">{profile.total_raves} Raves</span>
              {profile.home_city && <span className="badge">{profile.home_city}, {profile.home_state}</span>}
            </div>

            {user && user.id !== userId && (
              <button
                className={hasRaved ? 'btn-secondary' : 'btn-primary'}
                style={{ marginTop: '16px' }}
                onClick={handleRave}
                disabled={raving}
              >
                {raving ? '...' : hasRaved ? 'Remove Rave' : 'Give Rave'}
              </button>
            )}
          </div>
        </div>

        {profile.bio && (
          <div style={{ marginTop: '24px' }}>
            <h3 style={{ marginBottom: '8px' }}>About</h3>
            <p style={{ color: 'var(--text-secondary)', lineHeight: '1.6' }}>{profile.bio}</p>
          </div>
        )}

        {profile.portfolio_urls && profile.portfolio_urls.length > 0 && (
          <div style={{ marginTop: '24px' }}>
            <h3 style={{ marginBottom: '8px' }}>Portfolio</h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {profile.portfolio_urls.map((url: string, idx: number) => (
                <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="badge" style={{ color: 'var(--primary)' }}>
                  Link {idx + 1}
                </a>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border)', fontSize: '13px', color: 'var(--text-secondary)' }}>
          Member since {new Date(profile.created_at).toLocaleDateString()}
        </div>
      </div>
    </div>
  );
}
