'use client';
import { useState } from 'react';
import { api, ShootDay } from '@/lib/api';
import { errorText } from '@/lib/errors';
import ConfirmDialog from '../ConfirmDialog';
import EmptyState from '../EmptyState';
import ErrorState from '../ErrorState';
import { Field, FormDialog, formatDay, hhmm, MakeContext, SkeletonList, useLoad } from './shared';

const EMPTY = { shoot_date: '', title: '', call_time: '', wrap_time: '', location_name: '', address: '', status: 'planned' };

export default function ScheduleTab({ ctx, onOpenSheet }: { ctx: MakeContext; onOpenSheet: (dayId: string) => void }) {
  const { teamId, userId, ownerId } = ctx;
  const isOwner = ownerId === userId;
  const days = useLoad(() => api.makeShootDays(teamId), ctx.tick, [teamId]);
  const [editing, setEditing] = useState<ShootDay | 'new' | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<ShootDay | null>(null);
  const [actionError, setActionError] = useState('');

  function open(day: ShootDay | 'new') {
    setFormError('');
    setForm(day === 'new' ? EMPTY : {
      shoot_date: day.shoot_date, title: day.title, call_time: hhmm(day.call_time), wrap_time: hhmm(day.wrap_time),
      location_name: day.location_name || '', address: day.address || '', status: day.status,
    });
    setEditing(day);
  }

  async function save() {
    if (!editing) return;
    setBusy(true);
    setFormError('');
    const body = {
      shoot_date: form.shoot_date, title: form.title, call_time: form.call_time || null, wrap_time: form.wrap_time || null,
      location_name: form.location_name || null, address: form.address || null, status: form.status as ShootDay['status'],
    };
    try {
      if (editing === 'new') await api.makeCreateShootDay(teamId, body);
      else await api.makeUpdateShootDay(teamId, editing.id, body);
      setEditing(null);
      await days.reload(true);
    } catch (err) {
      setFormError(errorText(err, "Couldn't save the shoot day. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    const id = deleting.id;
    setDeleting(null);
    try {
      await api.makeDeleteShootDay(teamId, id);
      await days.reload(true);
    } catch (err) {
      setActionError(errorText(err, "Couldn't delete that shoot day. Try again."));
    }
  }

  if (days.loading) return <SkeletonList label="Loading schedule" />;
  if (days.error) return <ErrorState message={days.error} onRetry={() => days.reload()} />;
  const list = days.data || [];

  return (
    <section aria-label="Schedule">
      {isOwner && (
        <div style={{ marginBottom: '16px', textAlign: 'right' }}>
          <button type="button" className="btn-primary" onClick={() => open('new')}>Add shoot day</button>
        </div>
      )}
      {actionError && <p role="alert" className="field-error">{actionError}</p>}
      {list.length === 0 ? (
        <EmptyState
          title="No shoot days yet."
          help={isOwner ? 'Add the first shoot day with its date, call time and location. Everyone on the team is told when it changes.' : 'The team owner adds shoot days here. You are told when one is added or moved.'}
        />
      ) : (
        <div className="row-list">
          {list.map((d) => (
            <div key={d.id} className="row" data-testid="shoot-day">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'baseline' }}>
                <h3>{formatDay(d.shoot_date)}</h3>
                {d.status !== 'planned' && <span className="tag">{d.status}</span>}
              </div>
              <p style={{ marginTop: '2px' }}>{d.title}</p>
              <p className="meta" style={{ marginTop: '2px' }}>
                {d.call_time && <span>Call {hhmm(d.call_time)}</span>}
                {d.wrap_time && <span>Wrap {hhmm(d.wrap_time)}</span>}
                {d.location_name && <span>{d.location_name}</span>}
              </p>
              <div style={{ display: 'flex', gap: '14px', marginTop: '8px' }}>
                {(d.has_call_sheet || isOwner) && (
                  <button type="button" className="btn-link" onClick={() => onOpenSheet(d.id)}>
                    {d.has_call_sheet ? `Call sheet (${d.call_sheet_status})` : 'Make call sheet'}
                  </button>
                )}
                {isOwner && <button type="button" className="btn-link" onClick={() => open(d)} aria-label={`Edit ${d.title}`}>Edit</button>}
                {isOwner && <button type="button" className="btn-link" onClick={() => setDeleting(d)} aria-label={`Delete ${d.title}`}>Delete</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <FormDialog title={editing === 'new' ? 'Add shoot day' : 'Edit shoot day'} submitLabel="Save shoot day" busy={busy} error={formError} onClose={() => setEditing(null)} onSubmit={save}>
          <div className="make-form-row">
            <Field label="Date"><input type="date" value={form.shoot_date} onChange={(e) => setForm({ ...form, shoot_date: e.target.value })} required /></Field>
            <Field label="Call time"><input type="time" value={form.call_time} onChange={(e) => setForm({ ...form, call_time: e.target.value })} /></Field>
            <Field label="Wrap time"><input type="time" value={form.wrap_time} onChange={(e) => setForm({ ...form, wrap_time: e.target.value })} /></Field>
          </div>
          <Field label="Title"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} placeholder="Day 1: Rooftop" required /></Field>
          <Field label="Location"><input value={form.location_name} onChange={(e) => setForm({ ...form, location_name: e.target.value })} maxLength={200} /></Field>
          <Field label="Address"><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={500} /></Field>
          <Field label="Status">
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="planned">Planned</option>
              <option value="shot">Shot</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </Field>
        </FormDialog>
      )}
      {deleting && (
        <ConfirmDialog title="Delete this shoot day?" body={`"${deleting.title}" and its call sheet are removed. Everyone on the team is told.`} confirmLabel="Delete" danger onConfirm={remove} onCancel={() => setDeleting(null)} />
      )}
    </section>
  );
}
