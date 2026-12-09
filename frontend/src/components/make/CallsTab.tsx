'use client';
import { useState } from 'react';
import { api, MakeCall } from '@/lib/api';
import { errorText } from '@/lib/errors';
import ConfirmDialog from '../ConfirmDialog';
import EmptyState from '../EmptyState';
import ErrorState from '../ErrorState';
import { Field, FormDialog, MakeContext, SkeletonList, useLoad } from './shared';

const PROVIDER_LABEL: Record<MakeCall['provider'], string> = { google_meet: 'Google Meet', zoom: 'Zoom', external: 'Other link' };
const EMPTY = { title: '', when: '', duration: '30', url: '', notes: '' };

export default function CallsTab({ ctx }: { ctx: MakeContext }) {
  const { teamId, userId, ownerId } = ctx;
  const calls = useLoad(() => api.makeCalls(teamId), ctx.tick, [teamId]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState<MakeCall | null>(null);

  async function create() {
    setBusy(true);
    setFormError('');
    try {
      await api.makeCreateCall(teamId, {
        title: form.title,
        starts_at: new Date(form.when).toISOString(),
        duration_min: Number(form.duration),
        join_url: form.url.trim(),
        notes: form.notes || undefined,
      });
      setAdding(false);
      setForm(EMPTY);
      await calls.reload(true);
    } catch (err) {
      setFormError(errorText(err, "Couldn't schedule the call. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!cancelling) return;
    const id = cancelling.id;
    setCancelling(null);
    try {
      await api.makeCancelCall(teamId, id);
      await calls.reload(true);
    } catch (err) {
      setError(errorText(err, "Couldn't cancel that call. Try again."));
    }
  }

  async function ics(c: MakeCall) {
    setError('');
    try { await api.makeDownloadIcs(teamId, c.id); } catch (err) { setError(errorText(err, "Couldn't download the calendar file. Try again.")); }
  }

  if (calls.loading) return <SkeletonList label="Loading calls" />;
  if (calls.error) return <ErrorState message={calls.error} onRetry={() => calls.reload()} />;
  const list = calls.data || [];

  return (
    <section aria-label="Calls">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
        <p className="muted" style={{ fontSize: '14px' }}>Konnect schedules calls. It does not host them: paste a Google Meet, Zoom or other https link.</p>
        <button type="button" className="btn-primary" onClick={() => setAdding(true)}>Schedule a call</button>
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      {list.length === 0 ? (
        <EmptyState title="No calls scheduled." help="Create the meeting in Meet or Zoom, then paste its link here. Everyone can add it to their calendar." />
      ) : (
        <div className="row-list">
          {list.map((c) => {
            const start = new Date(c.starts_at);
            const cancelled = c.status === 'cancelled';
            return (
              <div key={c.id} className="row" data-testid="call-row">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'baseline' }}>
                  <h3 style={cancelled ? { textDecoration: 'line-through' } : undefined}>{c.title}</h3>
                  <span className="tag">{cancelled ? 'Cancelled' : PROVIDER_LABEL[c.provider]}</span>
                </div>
                <p className="meta" style={{ marginTop: '2px' }}>
                  <span>{start.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                  <span>{c.duration_min} min</span>
                  {c.my_calendar_status === 'synced' && <span>On your Google Calendar</span>}
                  {c.my_calendar_status === 'error' && <span style={{ color: 'var(--error)' }}>Google Calendar sync failed</span>}
                </p>
                {c.notes && <p className="muted" style={{ fontSize: '14px', marginTop: '4px' }}>{c.notes}</p>}
                {!cancelled && (
                  <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '8px' }}>
                    <a href={c.join_url} target="_blank" rel="noopener noreferrer">Open meeting link</a>
                    <a href={c.google_add_url} target="_blank" rel="noopener noreferrer">Add to Google Calendar</a>
                    <button type="button" className="btn-link" onClick={() => ics(c)}>Download .ics</button>
                    {(c.created_by === userId || ownerId === userId) && (
                      <button type="button" className="btn-link" onClick={() => setCancelling(c)} aria-label={`Cancel ${c.title}`}>Cancel call</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {adding && (
        <FormDialog title="Schedule a call" submitLabel="Schedule call" busy={busy} error={formError} onClose={() => setAdding(false)} onSubmit={create}>
          <Field label="Title"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} required /></Field>
          <div className="make-form-row">
            <Field label="Starts"><input type="datetime-local" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} required /></Field>
            <Field label="Minutes"><input type="number" min={5} max={720} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} required /></Field>
          </div>
          <Field label="Meeting link (https)"><input type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://meet.google.com/abc-defg-hij" required /></Field>
          <Field label="Notes"><textarea rows={2} value={form.notes} maxLength={1000} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </FormDialog>
      )}
      {cancelling && (
        <ConfirmDialog title="Cancel this call?" body="It is marked cancelled for everyone and removed from connected Google calendars." confirmLabel="Cancel call" danger onConfirm={cancel} onCancel={() => setCancelling(null)} />
      )}
    </section>
  );
}
