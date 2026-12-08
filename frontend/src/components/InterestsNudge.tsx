'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';

const KEY = 'interests_nudge_at';
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

/** One line under the feed header for people who skipped the picker. At most once per 3 days. */
export default function InterestsNudge() {
  const { user } = useAuth();
  const [show, setShow] = useState(false);
  const s = user?.settings;
  const skipped = !!s && !!s.interests_skipped_at && !s.interests_completed_at;

  useEffect(() => {
    if (!skipped) return setShow(false);
    const last = Number(localStorage.getItem(KEY) || 0);
    if (Date.now() - last > THREE_DAYS_MS) setShow(true);
  }, [skipped]);

  if (!show) return null;
  return (
    <div className="banner" role="status">
      <span>Pick your interests so the feed fits you.</span>
      <Link href="/onboarding" className="btn-link" onClick={() => localStorage.setItem(KEY, String(Date.now()))}>Pick interests</Link>
      <button type="button" className="btn-link" onClick={() => { localStorage.setItem(KEY, String(Date.now())); setShow(false); }}>Not now</button>
    </div>
  );
}
