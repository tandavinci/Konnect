'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, VerificationStatus } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import { SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';
import ConfirmDialog from '@/components/ConfirmDialog';
import VerifiedBadge from '@/components/VerifiedBadge';

export default function VerifyPage() {
  return (
    <RequireAuth what="verify your identity">
      <Verify />
    </RequireAuth>
  );
}

function Verify() {
  const { refreshUser } = useAuth();
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [loadError, setLoadError] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setStatus(await api.getVerificationStatus());
    } catch (err) {
      setLoadError(errorText(err, "Couldn't load your verification status. Try again."));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // While the vendor check runs in another tab, look for the result every 5 seconds.
  useEffect(() => {
    if (status?.status !== 'pending' || status.is_stub) return;
    const t = setInterval(async () => {
      try {
        const next = await api.getVerificationStatus();
        setStatus(next);
        if (next.verified) refreshUser();
      } catch { /* the next tick tries again */ }
    }, 5000);
    return () => clearInterval(t);
  }, [status, refreshUser]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setActionError('');
    try {
      await fn();
      await load();
      await refreshUser();
    } catch (err) {
      setActionError(errorText(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    await act(async () => {
      const started = await api.startVerification();
      if (started.url) window.open(started.url, '_blank', 'noopener,noreferrer');
    });
  }

  return (
    <div className="container page" style={{ maxWidth: '620px' }}>
      <header className="page-head">
        <div>
          <h1>Verify your identity</h1>
          <p>Verified members can follow people and comment on posts.</p>
        </div>
      </header>

      {status === null && !loadError ? (
        <SkeletonRows count={3} label="Loading your verification status" />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : status && (
        <div style={{ display: 'grid', gap: '20px' }}>
          {status.is_stub && (
            <p role="note" className="badge" style={{ justifySelf: 'start', color: 'var(--amber-text)', borderColor: 'var(--amber-text)' }}>
              Test mode: no real ID check
            </p>
          )}
          {actionError && <p role="alert" className="field-error">{actionError}</p>}

          {status.verified ? (
            <>
              <p><VerifiedBadge verified /> {status.verified_at && <span className="muted">since {new Date(status.verified_at).toLocaleDateString()}</span>}</p>
              <p className="muted">You can follow people and comment now. Konnect keeps only the result, not your ID or face images.</p>
              <div>
                <button className="btn-secondary" onClick={() => setConfirmWithdraw(true)} disabled={busy}>Withdraw and delete my record</button>
              </div>
            </>
          ) : status.status === 'pending' ? (
            <>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>Check in progress</h2>
              {status.is_stub ? (
                <>
                  <p className="muted">Test mode skips the ID and face scan. Finish the check to see the verified state.</p>
                  <div style={{ display: 'flex', gap: '12px' }}>
                    <button className="btn-primary" disabled={busy} onClick={() => act(() => api.completeStubVerification('verified'))}>Finish test verification</button>
                    <button className="btn-secondary" disabled={busy} onClick={() => act(() => api.completeStubVerification('rejected'))}>Fail the test check</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted">Finish the ID and face scan in the tab that opened. This page updates when the result arrives.</p>
                  <div><button className="btn-secondary" disabled={busy} onClick={start}>Open the check again</button></div>
                </>
              )}
            </>
          ) : (
            <>
              {status.status === 'rejected' && (
                <p role="alert" className="field-error">The last check did not pass{status.reason_code ? ` (${status.reason_code.replace(/_/g, ' ')})` : ''}. You can try again.</p>
              )}
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>What happens</h2>
              <p className="muted" style={{ lineHeight: 1.6 }}>{status.purpose}</p>
              <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '14px' }}>
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: 'auto', marginTop: '4px' }} />
                <span>I agree to this check for the purpose above.</span>
              </label>
              <div>
                <button className="btn-primary" disabled={!consent || busy} onClick={start}>{busy ? 'Starting' : 'Start verification'}</button>
              </div>
            </>
          )}
          <p className="muted" style={{ fontSize: '13px' }}><Link href="/profile">Back to profile</Link></p>
        </div>
      )}

      {confirmWithdraw && (
        <ConfirmDialog
          title="Delete your verification?"
          body="You lose the Verified badge. Following and commenting stop until you verify again."
          confirmLabel="Delete record"
          danger
          busy={busy}
          onCancel={() => setConfirmWithdraw(false)}
          onConfirm={async () => { await act(() => api.withdrawVerification()); setConfirmWithdraw(false); }}
        />
      )}
    </div>
  );
}
