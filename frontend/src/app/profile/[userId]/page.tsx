'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { api, ApiError, MediaItem, ProfileLink } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/Toast';
import { SkeletonBlock, SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import Link from 'next/link';
import VerifiedBadge from '@/components/VerifiedBadge';
import ProfileLinks from '@/components/ProfileLinks';
import ProfileMedia from '@/components/ProfileMedia';
import ProfilePackages from '@/components/ProfilePackages';
import ProfileRaves from '@/components/ProfileRaves';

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
  verified: boolean;
  follower_count: number;
  following_count: number;
  links: ProfileLink[];
  media: MediaItem[];
}

function linkLabel(url: string, idx: number) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return `Link ${idx + 1}`;
  }
}

export default function UserProfilePage() {
  const params = useParams();
  const userId = params.userId as string;
  const { user } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasRaved, setHasRaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryable, setRetryable] = useState(true);
  const [raving, setRaving] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getProfile(userId);
      setProfile(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setError('This profile was removed or never existed.');
        setRetryable(false);
      } else {
        setError(errorText(err, "Couldn't load this profile. Try again."));
        setRetryable(true);
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (!user) return;
    api.request(`/raves/check/${userId}`).then((res) => setHasRaved(res.hasRaved)).catch(() => {});
  }, [userId, user]);

  useEffect(() => {
    if (!user || user.id === userId) return;
    api.request<{ following: boolean }>(`/follows/${userId}`).then((res) => setFollowing(res.following)).catch(() => {});
  }, [userId, user]);

  async function handleFollow() {
    if (!profile || followBusy) return;
    setFollowBusy(true);
    try {
      const next = following ? await api.unfollow(userId) : await api.follow(userId);
      setFollowing(next.following);
      setProfile({ ...profile, follower_count: next.follower_count, following_count: next.following_count });
    } catch (err) {
      toast(errorText(err, "Couldn't update the follow. Try again."));
    } finally {
      setFollowBusy(false);
    }
  }

  async function handleRave() {
    if (!profile || raving) return;
    const wasRaved = hasRaved;
    const delta = wasRaved ? -1 : 1;
    // Optimistic update, rolled back if the request fails
    setRaving(true);
    setHasRaved(!wasRaved);
    setProfile({ ...profile, total_raves: profile.total_raves + delta });
    try {
      if (wasRaved) await api.revokeRave(userId);
      else await api.giveRave(userId);
    } catch (err) {
      setHasRaved(wasRaved);
      setProfile((p) => (p ? { ...p, total_raves: p.total_raves - delta } : p));
      toast(errorText(err, "Couldn't update your Rave. Try again."));
    } finally {
      setRaving(false);
    }
  }

  if (loading) {
    return (
      <div className="container page" style={{ maxWidth: '700px' }} role="status" aria-label="Loading profile">
        <SkeletonBlock width="25%" height={14} />
        <div style={{ margin: '20px 0 8px' }}><SkeletonBlock width="55%" height={32} /></div>
        <SkeletonBlock width="35%" height={14} />
        <div style={{ marginTop: '32px' }}><SkeletonRows count={2} /></div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="container page" style={{ maxWidth: '700px' }}>
        <Link href="/feed" className="muted" style={{ fontSize: '14px' }}>Feed</Link>
        <ErrorState message={error || 'This profile was removed or never existed.'} onRetry={retryable ? loadProfile : undefined} />
      </div>
    );
  }

  return (
    <div className="container page" style={{ maxWidth: '700px' }}>
      <nav aria-label="Breadcrumb" className="muted" style={{ fontSize: '14px', marginBottom: '20px' }}>
        <Link href="/feed">Feed</Link> / <span>{profile.full_name}</span>
      </nav>

      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
        <div>
          <h1>{profile.full_name} <VerifiedBadge verified={profile.verified} /></h1>
          <p className="meta" style={{ marginTop: '8px' }}>
            {profile.primary_craft && <span>{profile.primary_craft}</span>}
            {profile.secondary_craft && <span>{profile.secondary_craft}</span>}
            {profile.home_city && <span>{profile.home_city}, {profile.home_state}</span>}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p className="big-number" style={{ color: 'var(--brass)' }} aria-live="polite">{profile.total_raves}</p>
          <p className="muted" style={{ fontSize: '13px', marginTop: '4px' }}>Raves</p>
        </div>
      </header>

      <p className="muted" style={{ marginTop: '12px', fontSize: '14px' }}>
        <span>{profile.follower_count} followers</span> · <span>{profile.following_count} following</span>
      </p>
      {user && user.id !== userId && (
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginTop: '20px' }}>
          {user.verified || following ? (
            <button className={following ? 'btn-secondary' : 'btn-primary'} onClick={handleFollow} disabled={followBusy} aria-pressed={following}>
              {following ? 'Following' : 'Follow'}
            </button>
          ) : (
            <Link href="/verify" className="btn-link">Verify your identity to follow</Link>
          )}
        <button
          className={hasRaved ? 'btn-secondary' : 'btn-primary'}
          onClick={handleRave}
          disabled={raving}
          aria-pressed={hasRaved}
        >
          {hasRaved ? 'Raved. Undo' : 'Give a Rave'}
        </button>
        </div>
      )}

      <hr className="divider" />

      <section>
        <h2 style={{ marginBottom: '8px' }}>About</h2>
        <p className={profile.bio ? '' : 'muted'} style={{ lineHeight: 1.65, maxWidth: '65ch' }}>
          {profile.bio || 'No bio yet.'}
        </p>
      </section>

      <section style={{ marginTop: '28px' }}>
        <h2 style={{ marginBottom: '8px' }}>Raves</h2>
        <ProfileRaves userId={userId} key={profile.total_raves} />
      </section>
      <section style={{ marginTop: '28px' }}>
        <h2 style={{ marginBottom: '8px' }}>Photos and video</h2>
        <ProfileMedia media={profile.media ?? []} />
      </section>
      <section style={{ marginTop: '28px' }}>
        <h2 style={{ marginBottom: '8px' }}>Crew packages</h2>
        <ProfilePackages userId={userId} canInvite={!!user && user.id !== userId} />
      </section>
      <section style={{ marginTop: '28px' }}>
        <h2 style={{ marginBottom: '8px' }}>Links</h2>
        <ProfileLinks links={profile.links ?? []} />
      </section>
      <section style={{ marginTop: '28px' }}>
        <h2 style={{ marginBottom: '8px' }}>Portfolio</h2>
        {profile.portfolio_urls && profile.portfolio_urls.length > 0 ? (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {profile.portfolio_urls.map((url: string, idx: number) => (
              <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="tag">
                {linkLabel(url, idx)}
              </a>
            ))}
          </div>
        ) : (
          <p className="muted">No portfolio links yet.</p>
        )}
      </section>

      <p className="muted" style={{ marginTop: '36px', fontSize: '13px' }}>
        Member since {new Date(profile.created_at).toLocaleDateString()}
      </p>
    </div>
  );
}
