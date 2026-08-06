'use client';

import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';

export default function HomePage() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="container" style={{ padding: '60px 20px', textAlign: 'center' }}>Loading...</div>;
  }

  if (!user) {
    return (
      <div className="container" style={{ padding: '60px 20px', textAlign: 'center' }}>
        <h1 style={{ fontSize: '3rem', marginBottom: '16px' }}>Konnect</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '1.2rem', marginBottom: '40px' }}>
          The professional network for filmmakers. Showcase your craft, discover crew, and land gigs.
        </p>
        <div style={{ display: 'flex', gap: '16px', justifyContent: 'center' }}>
          <Link href="/auth/login">
            <button className="btn-primary" style={{ padding: '14px 32px', fontSize: '16px' }}>Log In</button>
          </Link>
          <Link href="/auth/register">
            <button className="btn-secondary" style={{ padding: '14px 32px', fontSize: '16px' }}>Sign Up</button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container" style={{ padding: '40px 20px' }}>
      <section style={{ marginBottom: '40px' }}>
        <h2 style={{ marginBottom: '8px' }}>Welcome back, {user.full_name}</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          <span className="badge badge-rave">{user.total_raves} Raves</span>
          {user.primary_craft && <span className="badge" style={{ marginLeft: '8px' }}>{user.primary_craft}</span>}
        </p>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
        <Link href="/feed" style={{ textDecoration: 'none' }}>
          <div className="card">
            <h3 style={{ marginBottom: '8px' }}>Rave Feed</h3>
            <p style={{ color: 'var(--text-secondary)' }}>Discover trending filmmakers ranked by Rave velocity.</p>
          </div>
        </Link>
        <Link href="/jobs" style={{ textDecoration: 'none' }}>
          <div className="card">
            <h3 style={{ marginBottom: '8px' }}>Job Board</h3>
            <p style={{ color: 'var(--text-secondary)' }}>Browse open requirements and pitch for gigs.</p>
          </div>
        </Link>
        <Link href="/discover" style={{ textDecoration: 'none' }}>
          <div className="card">
            <h3 style={{ marginBottom: '8px' }}>Discover Nearby</h3>
            <p style={{ color: 'var(--text-secondary)' }}>Find crew members near your location.</p>
          </div>
        </Link>
        <Link href="/chat" style={{ textDecoration: 'none' }}>
          <div className="card">
            <h3 style={{ marginBottom: '8px' }}>Messages</h3>
            <p style={{ color: 'var(--text-secondary)' }}>Chat with hirers and collaborators.</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
