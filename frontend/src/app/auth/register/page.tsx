'use client';

import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import { errorText } from '@/lib/errors';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(email, password, fullName);
      router.push('/onboarding');
    } catch (err) {
      setError(errorText(err, "Couldn't create your account. Check the details and try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: '400px', padding: '72px 20px' }}>
      <div className="auth-theme"><ThemeToggle /></div>
      <Link href="/" className="nav-logo" style={{ display: 'inline-block', marginBottom: '32px' }}>Konnect</Link>
      <h1 style={{ marginBottom: '8px' }}>Create an account</h1>
      <p className="muted" style={{ marginBottom: '28px' }}>Add your craft and city after you sign up.</p>

      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '16px' }}>
          <label htmlFor="fullName" className="field-label">Full name</label>
          <input id="fullName" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} required autoFocus autoComplete="name" placeholder="Priya Nair" />
        </div>
        <div style={{ marginBottom: '16px' }}>
          <label htmlFor="email" className="field-label">Email</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="you@example.com" />
        </div>
        <div style={{ marginBottom: '20px' }}>
          <label htmlFor="password" className="field-label">Password</label>
          <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" aria-describedby={error ? 'register-error' : undefined} />
          {error && <p id="register-error" role="alert" className="field-error">{error}</p>}
        </div>
        <button type="submit" className="btn-primary" style={{ width: '100%', padding: '12px' }} disabled={loading}>
          {loading ? 'Creating account' : 'Create account'}
        </button>
      </form>
      <p className="muted" style={{ marginTop: '24px' }}>
        Already registered? <Link href="/auth/login">Log in</Link>
      </p>
    </div>
  );
}
