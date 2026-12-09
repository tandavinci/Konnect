'use client';
import { useEffect, useState } from 'react';
import { api, CallSheet, CallSheetEntry, CallSheetScene } from '@/lib/api';
import { errorText } from '@/lib/errors';
import EmptyState from '../EmptyState';
import ErrorState from '../ErrorState';
import { Field, formatDay, hhmm, MakeContext, SkeletonList, useLoad } from './shared';

export default function CallSheetsTab({ ctx, dayId, onPick }: { ctx: MakeContext; dayId: string | null; onPick: (dayId: string) => void }) {
  const { teamId } = ctx;
  const days = useLoad(() => api.makeShootDays(teamId), ctx.tick, [teamId]);

  useEffect(() => {
    if (!dayId && days.data && days.data.length > 0) onPick(days.data[0].id);
  }, [dayId, days.data, onPick]);

  if (days.loading) return <SkeletonList label="Loading call sheets" />;
  if (days.error) return <ErrorState message={days.error} onRetry={() => days.reload()} />;
  const list = days.data || [];
  if (list.length === 0) {
    return <EmptyState title="No shoot days to build a call sheet for." help="Add a shoot day on the Schedule tab first. A call sheet belongs to one shoot day." />;
  }

  return (
    <div className="make-layout">
      <nav aria-label="Shoot days">
        {list.map((d) => (
          <button key={d.id} type="button" className="make-channel" aria-current={dayId === d.id} onClick={() => onPick(d.id)}>
            <span>{formatDay(d.shoot_date)}</span>
            {d.call_sheet_status && <span className="tag">{d.call_sheet_status}</span>}
          </button>
        ))}
      </nav>
      {dayId && <SheetPane key={dayId} ctx={ctx} dayId={dayId} />}
    </div>
  );
}

const blankEntry = (): CallSheetEntry => ({ user_id: null, display_name: '', role: '', call_time: '', notes: '' });

function SheetPane({ ctx, dayId }: { ctx: MakeContext; dayId: string }) {
  const { teamId, userId, ownerId, members } = ctx;
  const isOwner = userId === ownerId;
  const sheet = useLoad(() => api.makeDaySheet(teamId, dayId), ctx.tick, [teamId, dayId]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CallSheet | null>(null);
  const [busy, setBusy] = useState<'save' | 'publish' | ''>('');
  const [error, setError] = useState('');

  function startEdit(existing: CallSheet | null) {
    setError('');
    setDraft(existing || ({
      id: '', shoot_day_id: dayId, general_call_time: '', hospital_name: '', hospital_address: '', emergency_contact: '', weather_note: '', scenes: [], notes: '',
      status: 'draft', version: 1, published_at: null, shoot_day: undefined as never,
      entries: members.map((m) => ({ user_id: m.user_id, display_name: m.full_name, role: m.role, call_time: '', notes: '' })),
    } as CallSheet));
    setEditing(true);
  }

  async function save(publish: boolean) {
    if (!draft) return;
    setBusy(publish ? 'publish' : 'save');
    setError('');
    try {
      const saved = await api.makeSaveSheet(teamId, dayId, {
        general_call_time: draft.general_call_time || null, hospital_name: draft.hospital_name || null, hospital_address: draft.hospital_address || null,
        emergency_contact: draft.emergency_contact || null, weather_note: draft.weather_note || null, notes: draft.notes || null,
        scenes: draft.scenes.filter((s) => s.scene_no.trim()),
        entries: draft.entries.filter((e) => e.display_name.trim()).map((e) => ({ ...e, call_time: e.call_time || null, role: e.role || null, notes: e.notes || null })),
      });
      if (publish) await api.makePublishSheet(teamId, saved.id);
      setEditing(false);
      await sheet.reload(true);
    } catch (err) {
      setError(errorText(err, "Couldn't save the call sheet. Try again."));
    } finally {
      setBusy('');
    }
  }

  if (sheet.loading) return <SkeletonList label="Loading call sheet" />;
  if (sheet.error) return <ErrorState message={sheet.error} onRetry={() => sheet.reload()} />;

  if (editing && draft) {
    const set = (patch: Partial<CallSheet>) => setDraft({ ...draft, ...patch });
    const setEntry = (i: number, patch: Partial<CallSheetEntry>) => set({ entries: draft.entries.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
    const setScene = (i: number, patch: Partial<CallSheetScene>) => set({ scenes: draft.scenes.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
    return (
      <form className="sheet" onSubmit={(e) => { e.preventDefault(); save(false); }} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); }}>
        <h2>Edit call sheet</h2>
        <div className="make-form-row" style={{ margin: '14px 0' }}>
          <Field label="General call"><input type="time" value={hhmm(draft.general_call_time)} onChange={(e) => set({ general_call_time: e.target.value })} /></Field>
          <Field label="Weather"><input value={draft.weather_note || ''} maxLength={500} onChange={(e) => set({ weather_note: e.target.value })} /></Field>
        </div>
        <div className="make-form-row" style={{ marginBottom: '14px' }}>
          <Field label="Nearest hospital"><input value={draft.hospital_name || ''} maxLength={200} onChange={(e) => set({ hospital_name: e.target.value })} /></Field>
          <Field label="Hospital address"><input value={draft.hospital_address || ''} maxLength={500} onChange={(e) => set({ hospital_address: e.target.value })} /></Field>
          <Field label="Emergency contact"><input value={draft.emergency_contact || ''} maxLength={200} onChange={(e) => set({ emergency_contact: e.target.value })} /></Field>
        </div>
        <h3>Scenes</h3>
        {draft.scenes.map((s, i) => (
          <div key={i} className="make-form-row" style={{ margin: '8px 0' }}>
            <input aria-label={`Scene ${i + 1} number`} placeholder="Scene no." value={s.scene_no} onChange={(e) => setScene(i, { scene_no: e.target.value })} />
            <input aria-label={`Scene ${i + 1} set`} placeholder="Set" value={s.set || ''} onChange={(e) => setScene(i, { set: e.target.value })} />
            <input aria-label={`Scene ${i + 1} pages`} placeholder="Pages" value={s.pages || ''} onChange={(e) => setScene(i, { pages: e.target.value })} />
            <button type="button" className="btn-link" onClick={() => set({ scenes: draft.scenes.filter((_, j) => j !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn-link" onClick={() => set({ scenes: [...draft.scenes, { scene_no: '' }] })}>Add scene</button>
        <h3 style={{ marginTop: '18px' }}>Crew</h3>
        {draft.entries.map((en, i) => (
          <div key={i} className="make-form-row" style={{ margin: '8px 0' }}>
            <input aria-label={`Crew ${i + 1} name`} placeholder="Name" value={en.display_name} onChange={(e) => setEntry(i, { display_name: e.target.value })} />
            <input aria-label={`Crew ${i + 1} role`} placeholder="Role" value={en.role || ''} onChange={(e) => setEntry(i, { role: e.target.value })} />
            <input aria-label={`Crew ${i + 1} call time`} type="time" value={hhmm(en.call_time)} onChange={(e) => setEntry(i, { call_time: e.target.value })} />
            <button type="button" className="btn-link" onClick={() => set({ entries: draft.entries.filter((_, j) => j !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn-link" onClick={() => set({ entries: [...draft.entries, blankEntry()] })}>Add crew line</button>
        <div style={{ marginTop: '14px' }}>
          <Field label="Notes"><textarea rows={3} value={draft.notes || ''} maxLength={5000} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
        {error && <p role="alert" className="field-error">{error}</p>}
        <div style={{ display: 'flex', gap: '12px', marginTop: '16px', alignItems: 'center' }}>
          <button type="submit" className="btn-secondary" disabled={!!busy}>{busy === 'save' ? 'Saving' : 'Save draft'}</button>
          <button type="button" className="btn-primary" disabled={!!busy} onClick={() => save(true)}>
            {busy === 'publish' ? 'Publishing' : draft.status === 'published' ? 'Save and republish' : 'Save and publish'}
          </button>
          <button type="button" className="btn-link" onClick={() => setEditing(false)}>Cancel</button>
          <span className="muted" style={{ fontSize: '12px', marginLeft: 'auto' }}><span className="kbd">Esc</span> to close</span>
        </div>
      </form>
    );
  }

  const s = sheet.data;
  if (!s) {
    return isOwner ? (
      <EmptyState title="No call sheet for this day." help="Start a draft. Only you see it until you publish." action={<button type="button" className="btn-primary" onClick={() => startEdit(null)}>Start call sheet</button>} />
    ) : (
      <EmptyState title="No call sheet yet." help="The owner has not published one for this day. You are told when it is out." />
    );
  }

  return (
    <article className="sheet print-area" aria-label="Call sheet">
      <h2>{s.shoot_day.title}</h2>
      <p className="muted">{formatDay(s.shoot_day.shoot_date)}{s.shoot_day.location_name ? `, ${s.shoot_day.location_name}` : ''}</p>
      <p className="meta" style={{ marginTop: '6px' }}>
        <span>{s.status === 'published' ? `Published, version ${s.version}` : 'Draft, only you can see it'}</span>
      </p>
      <dl className="sheet-meta">
        <div><dt>General call</dt><dd>{hhmm(s.general_call_time) || 'Not set'}</dd></div>
        <div><dt>Wrap</dt><dd>{hhmm(s.shoot_day.wrap_time) || 'Not set'}</dd></div>
        <div><dt>Address</dt><dd>{s.shoot_day.address || 'Not set'}</dd></div>
        <div><dt>Weather</dt><dd>{s.weather_note || 'Not set'}</dd></div>
        <div><dt>Nearest hospital</dt><dd>{[s.hospital_name, s.hospital_address].filter(Boolean).join(', ') || 'Not set'}</dd></div>
        <div><dt>Emergency contact</dt><dd>{s.emergency_contact || 'Not set'}</dd></div>
      </dl>
      {s.scenes.length > 0 && (
        <>
          <h3>Scenes</h3>
          <table><thead><tr><th>Scene</th><th>Set</th><th>Pages</th></tr></thead>
            <tbody>{s.scenes.map((sc, i) => <tr key={i}><td>{sc.scene_no}</td><td>{sc.set}</td><td>{sc.pages}</td></tr>)}</tbody></table>
        </>
      )}
      <h3>Crew</h3>
      {s.entries.length === 0 ? <p className="muted">No crew lines yet.</p> : (
        <table><thead><tr><th>Name</th><th>Role</th><th>Call</th></tr></thead>
          <tbody>{s.entries.map((en, i) => <tr key={en.id || i}><td>{en.display_name}</td><td>{en.role}</td><td>{hhmm(en.call_time)}</td></tr>)}</tbody></table>
      )}
      {s.notes && <><h3>Notes</h3><p style={{ whiteSpace: 'pre-wrap' }}>{s.notes}</p></>}
      <div className="no-print" style={{ display: 'flex', gap: '14px', marginTop: '18px' }}>
        <button type="button" className="btn-secondary" onClick={() => window.print()}>Print</button>
        {isOwner && <button type="button" className="btn-primary" onClick={() => startEdit(s)}>Edit</button>}
        {isOwner && s.status === 'draft' && (
          <button type="button" className="btn-primary" onClick={async () => {
            setError('');
            try { await api.makePublishSheet(teamId, s.id); await sheet.reload(true); } catch (err) { setError(errorText(err, "Couldn't publish. Try again.")); }
          }}>Publish</button>
        )}
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
    </article>
  );
}
