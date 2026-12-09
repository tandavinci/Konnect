'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, CalendarStatus, UserSettings } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { setTrackingConsent } from '@/lib/activity';
import { SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';
import ConfirmDialog from '@/components/ConfirmDialog';

export default function SettingsPage() {
  return (
    <RequireAuth what="open your settings">
      <Settings />
    </RequireAuth>
  );
}

function Settings() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'reset' | 'delete' | 'calendar' | null>(null);
  const [calendar, setCalendar] = useState<CalendarStatus | null>(null);
  const [calendarError, setCalendarError] = useState('');

  const load = useCallback(() => {
    setError('');
    api.getSettings()
      .then((s) => { setSettings(s); setTrackingConsent(s.tracking_consent); })
      .catch((err) => setError(errorText(err, "Couldn't load your settings. Try again.")));
  }, []);
  useEffect(load, [load]);

  const loadCalendar = useCallback(() => {
    setCalendarError('');
    api.calendarStatus().then(setCalendar).catch((err) => setCalendarError(errorText(err, "Couldn't load your calendar connection. Try again.")));
  }, []);
  useEffect(loadCalendar, [loadCalendar]);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('calendar');
    if (result === 'connected') setMessage('Google Calendar is connected.');
    if (result === 'failed') setCalendarError("Google didn't connect. Try again.");
  }, []);

  async function connectCalendar() {
    setBusy(true);
    setCalendarError('');
    try {
      const { url } = await api.calendarConnect();
      window.location.href = url;
    } catch (err) {
      setCalendarError(errorText(err, "Couldn't start the connection. Try again."));
      setBusy(false);
    }
  }

  async function toggle(on: boolean) {
    setBusy(true);
    setActionError('');
    setMessage('');
    try {
      const next = await api.updateSettings({ tracking_consent: on });
      setSettings(next);
      setTrackingConsent(next.tracking_consent);
      setMessage(on ? 'Activity tracking is on.' : 'Activity tracking is off.');
    } catch (err) {
      setActionError(errorText(err, "Couldn't save that. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function runConfirmed() {
    const which = confirm;
    setConfirm(null);
    if (!which) return;
    setBusy(true);
    setActionError('');
    setMessage('');
    try {
      if (which === 'calendar') {
        await api.calendarDisconnect();
        setMessage('Google Calendar is disconnected.');
        loadCalendar();
      } else if (which === 'reset') {
        await api.resetRecommendations();
        setMessage('Recommendations reset. Your picked interests stay.');
      } else {
        const r = await api.deleteActivityData();
        setMessage(r.events_deleted === 1 ? 'Deleted 1 recorded action.' : `Deleted ${r.events_deleted} recorded actions.`);
      }
    } catch (err) {
      setActionError(errorText(err, "Couldn't do that. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page" style={{ maxWidth: '720px' }}>
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          <p>What Konnect remembers about how you use it.</p>
        </div>
        <Link href="/profile" className="btn-link">Back to profile</Link>
      </header>
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !settings ? (
        <SkeletonRows count={3} label="Loading your settings" />
      ) : (
        <>
        <section aria-labelledby="activity-heading">
          <h2 id="activity-heading" style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>Activity</h2>
          {actionError && <p role="alert" className="field-error" style={{ marginTop: '10px' }}>{actionError}</p>}
          <div className="settings-row">
            <div className="settings-check">
              <input
                id="tracking-consent"
                type="checkbox"
                checked={settings.tracking_consent}
                disabled={busy}
                onChange={(e) => toggle(e.target.checked)}
              />
              <label htmlFor="tracking-consent">
                Let Konnect learn from what I look at and react to.
              </label>
            </div>
            <p className="muted" style={{ fontSize: '14px', marginLeft: '28px' }}>
              When this is on, Konnect counts which posts you see and how long you stay, and uses that to rank your feed. It is not shown to other
              members, and nobody can see who looked at their profile. Turn it off any time. With it off, only what you do on purpose
              (reacting, commenting, hiding, applying) is recorded.
            </p>
          </div>
          <div className="settings-row">
            <h3 style={{ fontSize: '1rem' }}>Reset recommendations</h3>
            <p className="muted" style={{ fontSize: '14px' }}>Clears what the feed learned from your activity and the list of posts you have already seen. The interests you picked stay.</p>
            <div><button type="button" className="btn-secondary" disabled={busy} onClick={() => setConfirm('reset')}>Reset recommendations</button></div>
          </div>
          <div className="settings-row">
            <h3 style={{ fontSize: '1rem' }}>Delete my activity data</h3>
            <p className="muted" style={{ fontSize: '14px' }}>Deletes the actions Konnect has recorded for you and what the feed learned from them. Raw actions are also deleted automatically after 90 days.</p>
            <div><button type="button" className="btn-secondary" disabled={busy} onClick={() => setConfirm('delete')}>Delete my activity data</button></div>
          </div>
          {message && <p role="status" style={{ marginTop: '14px', fontSize: '14px' }}>{message}</p>}
        </section>
        <section aria-labelledby="calendar-heading" style={{ marginTop: '32px' }}>
          <h2 id="calendar-heading" style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>Calendar</h2>
          <div className="settings-row">
            <p className="muted" style={{ fontSize: '14px' }}>
              Connect Google Calendar and team calls you are on are added to your own calendar. Konnect only writes events for calls; it does not read your other events
              and does not invite anyone by email. You can always download a .ics file instead.
            </p>
            {calendarError ? (
              <div role="alert">
                <p className="field-error">{calendarError}</p>
                <button type="button" className="btn-secondary" onClick={loadCalendar}>Retry</button>
              </div>
            ) : !calendar ? (
              <div className="skeleton" style={{ width: '40%', height: 18 }} role="status" aria-label="Loading calendar connection" />
            ) : calendar.connected ? (
              <div style={{ display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
                <span>Connected{calendar.google_email ? ` as ${calendar.google_email}` : ''}.</span>
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => setConfirm('calendar')}>Disconnect Google Calendar</button>
              </div>
            ) : calendar.configured ? (
              <div><button type="button" className="btn-primary" disabled={busy} onClick={connectCalendar}>Connect Google Calendar</button></div>
            ) : (
              <p style={{ fontSize: '14px' }}>Google Calendar is not set up on this server yet. Calls still have an Add to Google Calendar link and a .ics download.</p>
            )}
          </div>
        </section>        </>
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm === 'calendar' ? 'Disconnect Google Calendar?' : confirm === 'reset' ? 'Reset recommendations?' : 'Delete your activity data?'}
          body={confirm === 'calendar'
            ? 'Konnect stops adding calls to your calendar and revokes its access at Google. Events already on your calendar stay.'
            : confirm === 'reset'
            ? 'Your feed starts again from the interests you picked. This cannot be undone.'
            : 'Your recorded actions and what the feed learned from them are deleted. This cannot be undone.'}
          confirmLabel={confirm === 'calendar' ? 'Disconnect' : confirm === 'reset' ? 'Reset' : 'Delete'}
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={runConfirmed}
        />
      )}
    </div>
  );
}
