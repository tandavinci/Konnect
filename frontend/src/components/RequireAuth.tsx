'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { SkeletonBlock, SkeletonRows } from './Skeleton';
import EmptyState from './EmptyState';

/** Skeleton while the session loads, a log-in prompt when signed out, else the page. */
export default function RequireAuth({ children, what }: { children: React.ReactNode; what: string }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // First login: send people who have neither picked nor skipped interests to the picker once.
  const needsPicker = !!user?.settings && !user.settings.interests_completed_at && !user.settings.interests_skipped_at;
  useEffect(() => {
    if (needsPicker && pathname !== '/onboarding') router.replace('/onboarding');
  }, [needsPicker, pathname, router]);
  if (loading) {
    return (
      <div className="container page" role="status" aria-label="Loading">
        <SkeletonBlock width="40%" height={32} />
        <div style={{ marginTop: '24px' }}><SkeletonRows count={3} /></div>
      </div>
    );
  }
  if (!user) {
    return (
      <div className="container page">
        <EmptyState
          title="Log in to continue."
          help={`You need an account to ${what}.`}
          action={<Link href="/auth/login"><button className="btn-primary">Log in</button></Link>}
        />
      </div>
    );
  }
  if (needsPicker && pathname !== '/onboarding') return null;
  return <>{children}</>;
}
