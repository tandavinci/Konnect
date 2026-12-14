'use client';
import { track } from '@/lib/activity';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, CrewCall, CrewCallApplication } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { shortDate } from '@/lib/dates';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/Toast';
import { SkeletonRows, SkeletonBlock } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import ConfirmDialog from '@/components/ConfirmDialog';

const PERK_LABEL: Record<string, string> = { travel: 'Travel covered', food: 'Food on set', stay: 'Stay provided' };
export default function CrewCallDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();

  const [call, setCall] = useState<CrewCall | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [apps, setApps] = useState<CrewCallApplication[] | null>(null);
  const [appsError, setAppsError] = useState('');
  const [myApp, setMyApp] = useState<CrewCallApplication | null>(null);

  const [showApply, setShowApply] = useState(false);
  const [dayRate, setDayRate] = useState('');
  const [note, setNote] = useState('');
  const [applyError, setApplyError] = useState('');
  const [applying, setApplying] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [briefBusy, setBriefBusy] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const loadCall = useCallback(async () => {
    setError('');
    try {
      setCall(await api.getCrewCall(id));
    } catch (err) {
      setError(errorText(err, "Couldn't load this crew call. Try again."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { setLoading(true); loadCall(); }, [loadCall]);

  const isPoster = !!user && !!call && user.id === call.poster_id;

  const loadApps = useCallback(async () => {
    setAppsError('');
    setApps(null);
    try {
      setApps(await api.getCrewCallApplications(id));
    } catch (err) {
      setAppsError(errorText(err, "Couldn't load the applicants. Try again."));
    }
  }, [id]);

  useEffect(() => {
    if (isPoster) loadApps();
  }, [isPoster, loadApps]);

  // Applicants: find out whether this user already applied.
  useEffect(() => {
    if (!user || !call || isPoster) return;
    api.getMyCrewCallApplications()
      .then((mine) => setMyApp(mine.find((a) => a.crew_call_id === id && a.status !== 'withdrawn') || null))
      .catch(() => {});
  }, [user, call, isPoster, id]);

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    setApplyError('');
    const questions = call?.screening_questions || [];
    if (questions.some((q) => !(answers[q.id] || '').trim())) {
      setApplyError('Answer every question before you send.');
      return;
    }
    setApplying(true);
    try {
      const created = await api.applyToCrewCall(
        id, dayRate.trim() || undefined, note.trim() || undefined,
        questions.length ? questions.map((q) => ({ question_id: q.id, answer: answers[q.id].trim() })) : undefined,
      );
      track('apply', 'crew_call', id);
      setMyApp(created);
      setShowApply(false);
      loadCall();
    } catch (err) {
      setApplyError(errorText(err, "Couldn't send your application. Try again."));
    } finally {
      setApplying(false);
    }
  }

  async function openBrief() {
    setBriefBusy(true);
    try {
      const file = await api.crewCallBriefUrl(id);
      window.open(file.url, '_blank', 'noopener');
    } catch (err) {
      toast(errorText(err, "Couldn't open the brief file. Try again."));
    } finally {
      setBriefBusy(false);
    }
  }
  async function respond(app: CrewCallApplication, accept: boolean) {
    setBusyId(app.id);
    try {
      await api.respondToApplication(app.id, accept);
      await loadApps();
      loadCall();
    } catch (err) {
      toast(errorText(err, "Couldn't save that decision. Try again."));
    } finally {
      setBusyId(null);
    }
  }

  async function formTeam() {
    if (!call) return;
    setBusyId('team');
    try {
      const team = await api.createTeamFromCrewCall(id, call.title.length >= 2 ? call.title : undefined);
      router.push(`/teams/${team.id}`);
    } catch (err) {
      toast(errorText(err, "Couldn't form the team. Try again."));
      setBusyId(null);
    }
  }

  async function dispatchEmergency() {
    setBusyId('dispatch');
    try {
      const r = await api.dispatchEmergency(id);
      toast(r.notified === 0 ? 'No one is Available Today within 25 km right now.' : `Alert sent to ${r.notified} crew within ${r.radius_km} km.`);
    } catch (err) {
      toast(errorText(err, "Couldn't send the alert. Try again."));
    } finally {
      setBusyId(null);
    }
  }

  async function cancelCall() {
    setBusyId('cancel');
    try {
      await api.cancelCrewCall(id);
      setConfirmCancel(false);
      await loadCall();
      loadApps();
    } catch (err) {
      setConfirmCancel(false);
      toast(errorText(err, "Couldn't cancel the call. Try again."));
    } finally {
      setBusyId(null);
    }
  }

  if (loading || authLoading) {
    return (
      <div className="container page" style={{ maxWidth: '760px' }} role="status" aria-label="Loading crew call">
        <SkeletonBlock width="55%" height={32} />
        <div style={{ marginTop: '24px' }}><SkeletonRows count={3} /></div>
      </div>
    );
  }
  if (error || !call) {
    return (
      <div className="container page" style={{ maxWidth: '760px' }}>
        <ErrorState message={error || 'This crew call was closed or removed.'} onRetry={() => { setLoading(true); loadCall(); }} />
        <Link href="/crewcalls" className="btn-link">Back to crew calls</Link>
      </div>
    );
  }

  const place = call.location_city ? `${call.location_city}${call.location_state ? ', ' + call.location_state : ''}` : null;
  const accepted = apps?.some((a) => a.status === 'accepted') ?? false;
  const open = call.status === 'OPEN';

  return (
    <div className="container page" style={{ maxWidth: '760px' }}>
      <p style={{ marginBottom: '16px' }}><Link href="/crewcalls" className="btn-link">All crew calls</Link></p>
      <header style={{ marginBottom: '24px' }}>
        <p className="meta" style={{ marginBottom: '6px' }}>
          <span style={{ color: 'var(--primary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{call.target_craft}</span>
          {call.urgency === 'urgent' && <span style={{ color: 'var(--error)', fontWeight: 600 }}>URGENT</span>}
          {call.shift_hours && <span className="badge">{call.shift_hours}h day</span>}
          {call.project_type && <span className="badge">{call.project_type}</span>}
          {!open && <span className="badge">{call.status}</span>}
        </p>
        <h1>{call.title}</h1>
        <p className="meta" style={{ marginTop: '8px' }}>
          <span>{call.poster_name}</span>
          {call.poster_raves !== undefined && <span className="rave-count">{call.poster_raves} Raves</span>}
        </p>
      </header>

      <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '8px 24px', fontSize: '14px' }}>
        <dt className="muted">Dates</dt><dd>{shortDate(call.start_date)} to {shortDate(call.end_date)}</dd>
        {place && <><dt className="muted">Location</dt><dd>{place}</dd></>}
        <dt className="muted">Radius</dt><dd>{call.radius_km} km</dd>
        {call.day_rate && <><dt className="muted">Day rate</dt><dd>{call.day_rate}</dd></>}
        {call.shift_hours && <><dt className="muted">Shift</dt><dd>{call.shift_hours} hours</dd></>}
        {call.overtime_policy && <><dt className="muted">Overtime</dt><dd>{call.overtime_policy}</dd></>}
        {call.perks?.length > 0 && <><dt className="muted">Perks</dt><dd>{call.perks.map((p) => PERK_LABEL[p]).join(', ')}</dd></>}
        <dt className="muted">Applications</dt><dd>{Number(call.application_count || 0)}</dd>
      </dl>

      {call.description && <p style={{ marginTop: '24px', lineHeight: 1.65, maxWidth: '65ch', whiteSpace: 'pre-wrap' }}>{call.description}</p>}

      {call.has_brief && (
        <p style={{ marginTop: '20px' }}>
          {user ? (
            <button type="button" className="btn-secondary" onClick={openBrief} disabled={briefBusy}>
              {briefBusy ? 'Opening' : `Open brief file${call.brief_file_name ? `: ${call.brief_file_name}` : ''}`}
            </button>
          ) : (
            <span className="muted">There is a brief file on this call. <Link href="/auth/login">Log in</Link> to open it.</span>
          )}
        </p>
      )}
      {(call.required_skills?.length > 0 || call.required_equipment?.length > 0 || call.production_gear?.length > 0) && (
        <>
          <hr className="divider" />
          {call.required_skills?.length > 0 && (
            <section style={{ marginBottom: '16px' }}>
              <h2 style={{ fontSize: '1rem', marginBottom: '8px' }}>Skills</h2>
              <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', listStyle: 'none' }}>
                {call.required_skills.map((s) => <li key={s} className="tag">{s}</li>)}
              </ul>
            </section>
          )}
          {call.production_gear?.length > 0 && (
            <section style={{ marginBottom: '16px' }}>
              <h2 style={{ fontSize: '1rem', marginBottom: '8px' }}>Production provides</h2>
              <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', listStyle: 'none' }}>
                {call.production_gear.map((s) => <li key={s} className="tag">{s}</li>)}
              </ul>
            </section>
          )}
          {call.required_equipment?.length > 0 && (
            <section>
              <h2 style={{ fontSize: '1rem', marginBottom: '8px' }}>Gear the crew brings</h2>
              <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', listStyle: 'none' }}>
                {call.required_equipment.map((s) => <li key={s} className="tag">{s}</li>)}
              </ul>
            </section>
          )}
        </>
      )}

      <hr className="divider" />

      {isPoster ? (
        <section aria-labelledby="applicants-heading">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '12px', gap: '12px', flexWrap: 'wrap' }}>
            <h2 id="applicants-heading">Applicants</h2>
            {open && (
              <div style={{ display: 'flex', gap: '12px' }}>
                {call.urgency === 'urgent' && call.start_date.slice(0, 10) <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) && (
                  <button className="btn-primary" data-testid="emergency-dispatch" disabled={busyId === 'dispatch'} onClick={dispatchEmergency}>Emergency dispatch</button>
                )}
                <Link href={`/crewcalls/${id}/edit`}><button className="btn-secondary">Edit call</button></Link>
                <button className="btn-secondary" onClick={() => setConfirmCancel(true)}>Cancel call</button>
              </div>
            )}
          </div>

          {appsError ? (
            <ErrorState message={appsError} onRetry={loadApps} />
          ) : apps === null ? (
            <SkeletonRows count={2} label="Loading applicants" />
          ) : apps.length === 0 ? (
            <EmptyState
              title="No applications yet."
              help={open ? 'Crew in range are notified when a call goes up. A wider radius or a clearer title brings more.' : 'This call is closed.'}
              action={open ? <Link href={`/crewcalls/${id}/edit`}><button className="btn-secondary">Edit this call</button></Link> : undefined}
            />
          ) : (
            <div className="row-list">
              {apps.map((a) => (
                <div key={a.id} className="row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'baseline' }}>
                    <h3>{a.full_name}</h3>
                    <span
                      className="badge"
                      style={a.status === 'accepted' ? { color: 'var(--success)', borderColor: 'var(--success)' } : a.status === 'rejected' ? { color: 'var(--error)', borderColor: 'var(--error)' } : undefined}
                    >
                      {a.status}
                    </span>
                  </div>
                  <p className="meta" style={{ marginTop: '2px' }}>
                    {a.craft_name && <span>{a.craft_name}</span>}
                    {a.home_city && <span>{a.home_city}</span>}
                    <span className="rave-count">{a.total_raves ?? 0} Raves</span>
                    {a.day_rate && <span>{a.day_rate}/day</span>}
                  </p>
                  {a.note && <p style={{ marginTop: '8px', fontSize: '14px', maxWidth: '65ch' }}>{a.note}</p>}
                  {a.answers?.length > 0 && (
                    <dl style={{ marginTop: '10px', fontSize: '14px', maxWidth: '65ch' }}>
                      {a.answers.map((x) => (
                        <div key={x.question_id} style={{ marginBottom: '6px' }}>
                          <dt className="muted">{x.question}</dt>
                          <dd>{x.answer}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {a.status === 'pending' && open && (
                    <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                      <button className="btn-primary" onClick={() => respond(a, true)} disabled={busyId === a.id}>
                        {busyId === a.id ? 'Saving' : 'Accept'}
                      </button>
                      <button className="btn-secondary" onClick={() => respond(a, false)} disabled={busyId === a.id}>Decline</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {accepted && open && (
            <div style={{ marginTop: '24px' }}>
              <button className="btn-primary" onClick={formTeam} disabled={busyId === 'team'}>
                {busyId === 'team' ? 'Forming team' : 'Form team from accepted crew'}
              </button>
              <p className="muted" style={{ fontSize: '13px', marginTop: '8px' }}>Closes the call and opens a team chat with everyone you accepted.</p>
            </div>
          )}
          {accepted && !open && call.status === 'FILLED' && (
            <p style={{ marginTop: '24px' }}>Team formed. <Link href="/teams">Open your teams</Link></p>
          )}
        </section>
      ) : !user ? (
        <EmptyState
          title="Log in to apply."
          help="Your profile, Raves and day rate go with the application."
          action={<Link href="/auth/login"><button className="btn-primary">Log in</button></Link>}
        />
      ) : myApp ? (
        <section aria-labelledby="mine-heading">
          <h2 id="mine-heading" style={{ marginBottom: '8px' }}>Your application</h2>
          <p>
            <span className="badge">{myApp.status}</span>
            {myApp.day_rate && <span className="muted" style={{ marginLeft: '12px' }}>{myApp.day_rate}/day</span>}
          </p>
          {myApp.status === 'accepted' && <p className="muted" style={{ marginTop: '8px' }}>You are in. The producer will open a team chat.</p>}
          <p style={{ marginTop: '12px' }}><Link href="/applications">All my applications</Link></p>
        </section>
      ) : open ? (
        <section aria-labelledby="apply-heading">
          <h2 id="apply-heading" style={{ marginBottom: '12px' }}>Apply</h2>
          {!showApply ? (
            <button className="btn-primary" onClick={() => setShowApply(true)}>Apply to this call</button>
          ) : (
            <form className="card" onSubmit={apply} style={{ display: 'grid', gap: '14px' }}>
              <div>
                <label htmlFor="ap-rate" className="field-label">Day rate (optional)</label>
                <input id="ap-rate" value={dayRate} onChange={(e) => setDayRate(e.target.value)} placeholder="18,000 INR" maxLength={50} autoFocus />
              </div>
              <div>
                <label htmlFor="ap-note" className="field-label">Note (optional)</label>
                <textarea id="ap-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Gear you bring, dates you can do" maxLength={1000} style={{ resize: 'vertical' }} />
              </div>
              {call.screening_questions?.length > 0 && (
                <fieldset style={{ border: 0, display: 'grid', gap: '12px', padding: 0 }}>
                  <legend className="field-label">The producer asks</legend>
                  {call.screening_questions.map((q, i) => (
                    <div key={q.id}>
                      <label htmlFor={`ap-q-${i}`} className="field-label">{q.text}</label>
                      <input id={`ap-q-${i}`} value={answers[q.id] || ''} maxLength={1000} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
                    </div>
                  ))}
                </fieldset>
              )}
              {applyError && <p role="alert" className="field-error">{applyError}</p>}
              <div style={{ display: 'flex', gap: '12px' }}>
                <button type="submit" className="btn-primary" disabled={applying}>{applying ? 'Sending' : 'Send application'}</button>
                <button type="button" className="btn-secondary" onClick={() => setShowApply(false)}>Cancel</button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <p className="muted">This call is closed.</p>
      )}

      {confirmCancel && (
        <ConfirmDialog
          title="Cancel this crew call?"
          body="Pending applications are withdrawn and applicants are told the call is off."
          confirmLabel="Cancel the call"
          danger
          busy={busyId === 'cancel'}
          onConfirm={cancelCall}
          onCancel={() => setConfirmCancel(false)}
        />
      )}
    </div>
  );
}
