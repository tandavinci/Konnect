'use client';

import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import { errorText } from '@/lib/errors';

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      router.push('/');
    } catch (err) {
      setError(errorText(err, "Couldn't log you in. Check your details and try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: '400px', padding: '72px 20px' }}>
      <div className="auth-theme"><ThemeToggle /></div>
      <Link href="/" className="nav-logo" style={{ display: 'inline-block', marginBottom: '32px' }}>Konnect</Link>
      <h1 style={{ marginBottom: '8px' }}>Log in</h1>
      <p className="muted" style={{ marginBottom: '28px' }}>Demo: dop@demo.com / demo123456</p>

      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '16px' }}>
          <label htmlFor="email" className="field-label">Email</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" placeholder="you@example.com" />
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label htmlFor="password" className="field-label">Password</label>
          <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" aria-describedby={error ? 'login-error' : undefined} />
          {error && <p id="login-error" role="alert" className="field-error">{error}</p>}
        </div>
        <button type="submit" className="btn-primary" style={{ width: '100%', padding: '12px' }} disabled={loading}>
          {loading ? 'Logging in' : 'Log in'}
        </button>
      </form>
      <p className="muted" style={{ marginTop: '24px' }}>
        New here? <Link href="/auth/register">Create an account</Link>
      </p>
    </div>
  );
}
