'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useToast } from '@/components/Toast';
import { SkeletonBlock, SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import Link from 'next/link';
import VerifiedBadge from '@/components/VerifiedBadge';
import ProfileLinks from '@/components/ProfileLinks';
import ProfileMedia from '@/components/ProfileMedia';
import type { MediaItem, ProfileLink } from '@/lib/api';

export default function ProfilePage() {
  const { user, loading: authLoading, refreshUser } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [links, setLinks] = useState<ProfileLink[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [error, setError] = useState('');

  const loadFullProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const profile = await api.getMe();
      setBio(profile.bio || '');
      setLinks(await api.getMyLinks().catch(() => []));
      setMedia(await api.getMyMedia().catch(() => []));
    } catch (err) {
      setError(errorText(err, "Couldn't load your profile. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) loadFullProfile();
  }, [user, loadFullProfile]);

  useEffect(() => {
    if (!editing) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setEditing(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  async function handleSave() {
    setSaving(true);
    try {
      await api.updateProfile({ bio });
      setEditing(false);
      refreshUser();
    } catch (err) {
      toast(errorText(err, "Couldn't save your changes. Check your connection and try again."));
    } finally {
      setSaving(false);
    }
  }

  if (authLoading) {
    return (
      <div className="container page" style={{ maxWidth: '700px' }} role="status" aria-label="Loading profile">
        <SkeletonBlock width="50%" height={32} />
        <div style={{ marginTop: '24px' }}><SkeletonRows count={2} /></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container page" style={{ maxWidth: '700px' }}>
        <p>Log in to see your profile. <Link href="/auth/login">Log in</Link></p>
      </div>
    );
  }

  const tierLabel = ['Free', 'Pro', 'Studio'][user.account_tier] || 'Free';
  const canPost = user.account_tier > 0 || user.total_raves >= 5;

  return (
    <div className="container page" style={{ maxWidth: '700px' }}>
      <header style={{ marginBottom: '28px' }}>
        <h1>{user.full_name} <VerifiedBadge verified={user.verified} /></h1>
        <p className="meta" style={{ marginTop: '8px' }}>
          {user.primary_craft && <span>{user.primary_craft}</span>}
          {user.home_city && <span>{user.home_city}</span>}
          <span>{user.email}</span>
        </p>
      </header>

      <section aria-labelledby="stats-heading" style={{ display: 'flex', gap: '48px', flexWrap: 'wrap' }}>
        <h2 id="stats-heading" style={{ position: 'absolute', left: '-9999px' }}>Account</h2>
        <div>
          <p className="big-number">{user.total_raves}</p>
          <p className="muted" style={{ fontSize: '13px', marginTop: '4px' }}>Raves</p>
        </div>
        <div>
          <p className="big-number">{tierLabel}</p>
          <p className="muted" style={{ fontSize: '13px', marginTop: '4px' }}>Plan</p>
        </div>
        <div>
          <p className="big-number">{canPost ? 'Yes' : `${Math.max(0, 5 - user.total_raves)} to go`}</p>
          <p className="muted" style={{ fontSize: '13px', marginTop: '4px' }}>Can post jobs</p>
        </div>
      </section>

      <p style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginTop: '24px', fontSize: '14px' }}>
        <Link href="/profile/edit">Edit skills, gear and availability</Link>
        <Link href="/onboarding">Change craft and home base</Link>
        <Link href="/verify">{user.verified ? 'Identity verified' : 'Verify your identity'}</Link>
        <Link href="/applications">My applications</Link>
        <Link href="/teams">My teams</Link>
      </p>
      <hr className="divider" />

      <section aria-labelledby="bio-heading">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '12px' }}>
          <h2 id="bio-heading">Bio</h2>
          {!editing && !loading && !error && (
            <button className="btn-secondary" style={{ padding: '6px 14px', fontSize: '13px' }} onClick={() => setEditing(true)}>Edit</button>
          )}
        </div>
        {loading ? (
          <SkeletonRows count={1} label="Loading bio" />
        ) : error ? (
          <ErrorState message={error} onRetry={loadFullProfile} />
        ) : editing ? (
          <div>
            <label htmlFor="bio" className="field-label">About you</label>
            <textarea
              id="bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={5}
              autoFocus
              style={{ marginBottom: '12px', resize: 'vertical' }}
              placeholder="Your craft, the gear you own, recent credits, and where you're based."
            />
            <div style={{ display: 'flex', gap: '12px' }}>
              <button className="btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving' : 'Save'}
              </button>
              <button className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <p className={bio ? '' : 'muted'} style={{ lineHeight: 1.65, maxWidth: '65ch' }}>
            {bio || 'No bio yet. Add your craft, gear and recent credits so producers know what you bring.'}
          </p>
        )}
      </section>
      <hr className="divider" />
      <section aria-labelledby="media-heading">
        <h2 id="media-heading" style={{ marginBottom: '12px' }}>Photos and video</h2>
        <ProfileMedia media={media} own />
      </section>
      <hr className="divider" />
      <section aria-labelledby="links-heading">
        <h2 id="links-heading" style={{ marginBottom: '12px' }}>Links</h2>
        <ProfileLinks links={links} />
      </section>
    </div>
  );
}
