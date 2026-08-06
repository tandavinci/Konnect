'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import Link from 'next/link';

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      loadFullProfile();
    }
  }, [user]);

  async function loadFullProfile() {
    try {
      const profile = await api.getMe();
      setBio(profile.bio || '');
    } catch (err) {
      console.error('Failed to load profile:', err);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      await api.updateProfile({ bio });
      setEditing(false);
      refreshUser();
    } catch (err) {
      console.error('Failed to save profile:', err);
    } finally {
      setSaving(false);
    }
  }

  if (!user) {
    return (
      <div className="container" style={{ padding: '60px 20px', textAlign: 'center' }}>
        <p>Please <Link href="/auth/login">log in</Link> to view your profile.</p>
      </div>
    );
  }

  const tierLabel = ['Free', 'Pro', 'Studio'][user.account_tier] || 'Free';

  return (
    <div className="container" style={{ padding: '40px 20px', maxWidth: '700px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <h1>My Profile</h1>
      </header>

      <div className="card" style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
          <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'var(--surface-light)', flexShrink: 0 }} />
          <div>
            <h2>{user.full_name}</h2>
            <p style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>{user.email}</p>
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <span className="badge badge-rave">{user.total_raves} Raves</span>
              <span className="badge">{tierLabel}</span>
              {user.primary_craft && <span className="badge">{user.primary_craft}</span>}
              {user.home_city && <span className="badge">{user.home_city}</span>}
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3>Bio</h3>
          {!editing && <button className="btn-secondary" style={{ padding: '6px 14px', fontSize: '13px' }} onClick={() => setEditing(true)}>Edit</button>}
        </div>

        {editing ? (
          <div>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={4}
              style={{ marginBottom: '12px', resize: 'vertical' }}
              placeholder="Tell others about your experience, style, and what you're looking for..."
            />
            <div style={{ display: 'flex', gap: '12px' }}>
              <button className="btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : 'Save'}
              </button>
              <button className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <p style={{ color: bio ? 'var(--text-primary)' : 'var(--text-secondary)', lineHeight: '1.6' }}>
            {bio || 'No bio yet. Click Edit to add one.'}
          </p>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginBottom: '16px' }}>Account Stats</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', textAlign: 'center' }}>
          <div>
            <p style={{ fontSize: '2rem', fontWeight: 'bold', color: 'var(--primary)' }}>{user.total_raves}</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>Raves</p>
          </div>
          <div>
            <p style={{ fontSize: '2rem', fontWeight: 'bold' }}>{tierLabel}</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>Tier</p>
          </div>
          <div>
            <p style={{ fontSize: '2rem', fontWeight: 'bold' }}>{user.total_raves >= 5 ? 'Yes' : 'No'}</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>Can Post Jobs</p>
          </div>
        </div>
      </div>
    </div>
  );
}
