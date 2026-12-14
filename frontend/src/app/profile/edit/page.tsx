'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Skill, Equipment, Availability } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { addDays, isoDate, isValidIsoDate, shortDate } from '@/lib/dates';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';
import ConfirmDialog from '@/components/ConfirmDialog';
import InterestsSection from '@/components/InterestsSection';
import LinksSection from '@/components/LinksSection';
import MediaSection from '@/components/MediaSection';
import PackagesSection from '@/components/PackagesSection';

const SKILL_CATEGORIES: { value: Skill['category']; label: string }[] = [
  { value: 'technical', label: 'Technical' },
  { value: 'software', label: 'Software' },
  { value: 'specialty', label: 'Specialty' },
  { value: 'general', label: 'General' },
];
const GEAR_CATEGORIES: NonNullable<Equipment['category']>[] = ['camera', 'lens', 'lighting', 'grip', 'audio', 'drone', 'other'];
const AVAIL_STATUS: { value: Availability['status']; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'tentative', label: 'Tentative' },
  { value: 'busy', label: 'Busy' },
];

const legend = { fontFamily: 'var(--font-display)', fontSize: '1.15rem' } as const;

export default function ProfileEditPage() {
  return (
    <RequireAuth what="edit your profile">
      <ProfileEdit />
    </RequireAuth>
  );
}

function ProfileEdit() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [gear, setGear] = useState<Equipment[]>([]);
  const [avail, setAvail] = useState<Availability[]>([]);
  const [availableToday, setAvailableToday] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [liveOff, setLiveOff] = useState(false);
  const [confirmLive, setConfirmLive] = useState(false);

  const [skillName, setSkillName] = useState('');
  const [skillCat, setSkillCat] = useState<Skill['category']>('technical');
  const [gearName, setGearName] = useState('');
  const [gearBrand, setGearBrand] = useState('');
  const [gearCat, setGearCat] = useState<NonNullable<Equipment['category']>>('camera');
  const [from, setFrom] = useState(isoDate(new Date()));
  const [to, setTo] = useState(isoDate(addDays(new Date(), 6)));
  const [status, setStatus] = useState<Availability['status']>('available');
  const [rate, setRate] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, g, a, t] = await Promise.all([api.getSkills(), api.getEquipment(), api.getAvailability(), api.getAvailableToday()]);
      setAvailableToday(t.available_today);
      setSkills(s || []);
      setGear(g || []);
      setAvail(a || []);
      setError('');
    } catch (err) {
      setError(errorText(err, "Couldn't load your profile details. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Run a write, then reload the lists. Failures show above the sections and keep the form as typed.
  async function run(fn: () => Promise<unknown>, after?: () => void) {
    setActionError('');
    try {
      await fn();
      after?.();
      await load();
    } catch (err) {
      setActionError(errorText(err, "Couldn't save that change. Try again."));
    }
  }

  const datesOk = isValidIsoDate(from) && isValidIsoDate(to) && from <= to;

  return (
    <div className="container page" style={{ maxWidth: '720px' }}>
      <header className="page-head">
        <div>
          <h1>Edit profile</h1>
          <p>Skills, gear and the dates you are free. Crew calls only reach you if you are available.</p>
        </div>
        <Link href="/profile" className="btn-link">Back to profile</Link>
      </header>

      {loading ? (
        <SkeletonRows count={4} label="Loading your profile details" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => { setLoading(true); load(); }} />
      ) : (
        <div style={{ display: 'grid', gap: '40px' }}>
          {actionError && <p role="alert" className="field-error">{actionError}</p>}

          <section aria-labelledby="where-heading">
            <h2 id="where-heading" style={legend}>Craft, home base and location</h2>
            <p className="muted" style={{ margin: '8px 0 14px', fontSize: '14px' }}>
              Live location lets nearby crew calls find you. Stopping removes your live coordinates; your home base stays.
            </p>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <Link href="/onboarding"><button className="btn-secondary">Change craft and home base</button></Link>
              <button className="btn-secondary" onClick={() => setConfirmLive(true)}>Stop sharing live location</button>
            </div>
            {liveOff && <p role="status" className="muted" style={{ marginTop: '10px', fontSize: '14px' }}>Live location removed.</p>}
          </section>

          <MediaSection />
          <InterestsSection />
          <LinksSection />
          <PackagesSection />
          <section aria-labelledby="skills-heading">
            <h2 id="skills-heading" style={legend}>Skills</h2>
            {skills.length === 0 ? (
              <p className="muted" style={{ margin: '8px 0 14px' }}>No skills yet. Crew calls list required skills, so add the ones you can back up on set.</p>
            ) : (
              <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', listStyle: 'none', margin: '12px 0' }}>
                {skills.map((s) => (
                  <li key={s.id} className="tag" style={{ gap: '6px' }}>
                    {s.skill_name}
                    <button className="icon-btn" style={{ padding: 0 }} aria-label={`Remove ${s.skill_name}`} onClick={() => run(() => api.removeSkill(s.id))}>x</button>
                  </li>
                ))}
              </ul>
            )}
            <form
              onSubmit={(e) => { e.preventDefault(); if (skillName.trim()) run(() => api.addSkill(skillName.trim(), skillCat), () => setSkillName('')); }}
              style={{ display: 'grid', gap: '12px' }}
            >
              <div>
                <label htmlFor="sk-name" className="field-label">Add a skill</label>
                <input id="sk-name" value={skillName} onChange={(e) => setSkillName(e.target.value)} placeholder="Steadicam, DaVinci Resolve, Boom ops" maxLength={100} />
              </div>
              <div className="segmented" role="group" aria-label="Skill type">
                {SKILL_CATEGORIES.map((c) => (
                  <button key={c.value} type="button" aria-pressed={skillCat === c.value} onClick={() => setSkillCat(c.value)}>{c.label}</button>
                ))}
              </div>
              <div><button type="submit" className="btn-primary" disabled={!skillName.trim()}>Add skill</button></div>
            </form>
          </section>

          <section aria-labelledby="gear-heading">
            <h2 id="gear-heading" style={legend}>Gear</h2>
            {gear.length === 0 ? (
              <p className="muted" style={{ margin: '8px 0 14px' }}>No gear listed. If you own a camera package, lights or a recorder, add it so producers can see it.</p>
            ) : (
              <div className="row-list" style={{ margin: '12px 0' }}>
                {gear.map((g) => (
                  <div key={g.id} className="row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0' }}>
                    <div>
                      <p style={{ fontWeight: 500 }}>{g.equipment_name}</p>
                      <p className="muted" style={{ fontSize: '13px' }}>{[g.brand, g.category].filter(Boolean).join(' · ')}</p>
                    </div>
                    <button className="btn-link" aria-label={`Remove ${g.equipment_name}`} onClick={() => run(() => api.removeEquipment(g.id))}>Remove</button>
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!gearName.trim()) return;
                run(
                  () => api.addEquipment({ equipment_name: gearName.trim(), brand: gearBrand.trim() || undefined, category: gearCat, owns: true }),
                  () => { setGearName(''); setGearBrand(''); },
                );
              }}
              style={{ display: 'grid', gap: '12px' }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="gr-name" className="field-label">Gear name</label>
                  <input id="gr-name" value={gearName} onChange={(e) => setGearName(e.target.value)} placeholder="Sony FX6" maxLength={150} />
                </div>
                <div>
                  <label htmlFor="gr-brand" className="field-label">Brand (optional)</label>
                  <input id="gr-brand" value={gearBrand} onChange={(e) => setGearBrand(e.target.value)} placeholder="Sony" maxLength={100} />
                </div>
              </div>
              <div className="segmented" role="group" aria-label="Gear type" style={{ flexWrap: 'wrap' }}>
                {GEAR_CATEGORIES.map((c) => (
                  <button key={c} type="button" aria-pressed={gearCat === c} onClick={() => setGearCat(c)}>{c}</button>
                ))}
              </div>
              <div><button type="submit" className="btn-primary" disabled={!gearName.trim()}>Add gear</button></div>
            </form>
          </section>

          <section aria-labelledby="avail-heading">
            <h2 id="avail-heading" style={legend}>Availability and day rate</h2>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', margin: '12px 0', flexWrap: 'wrap' }}>
              <div>
                <p style={{ fontWeight: 500 }}>Available Today</p>
                <p className="muted" style={{ fontSize: '13px' }}>Urgent calls within 25 km of your live location can alert you. Share your live location on Discover too.</p>
              </div>
              <button
                type="button"
                className={availableToday ? 'btn-secondary' : 'btn-primary'}
                aria-pressed={availableToday}
                data-testid="available-today"
                onClick={async () => {
                  setActionError('');
                  try {
                    const next = await api.setAvailableToday(!availableToday);
                    await load();
                    if (availableToday && next.available_today) setActionError('Another window below still covers today. Remove it to switch off.');
                  } catch (err) {
                    setActionError(errorText(err, "Couldn't change Available Today. Try again."));
                  }
                }}
              >
                {availableToday ? 'Available today. Switch off' : 'Switch on'}
              </button>
            </div>
            {avail.length === 0 ? (
              <EmptyState
                title="No dates marked."
                help="Without an available window you will not match any crew call."
                action={
                  <button
                    className="btn-primary"
                    onClick={() => run(() => api.setAvailability({ available_from: isoDate(new Date()), available_to: isoDate(addDays(new Date(), 6)), status: 'available' }))}
                  >
                    Mark the next 7 days available
                  </button>
                }
              />
            ) : (
              <div className="row-list" style={{ margin: '12px 0' }}>
                {avail.map((a) => (
                  <div key={a.id} className="row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0' }}>
                    <div>
                      <p style={{ fontWeight: 500 }}>{shortDate(a.available_from)} to {shortDate(a.available_to)}</p>
                      <p className="muted" style={{ fontSize: '13px' }}>{[a.status, a.day_rate ? `${a.day_rate}/day` : null].filter(Boolean).join(' · ')}</p>
                    </div>
                    <button className="btn-link" aria-label={`Remove the window ${shortDate(a.available_from)} to ${shortDate(a.available_to)}`} onClick={() => run(() => api.removeAvailability(a.id))}>Remove</button>
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!datesOk) return;
                run(() => api.setAvailability({ available_from: from, available_to: to, status, day_rate: rate.trim() || undefined }), () => setRate(''));
              }}
              style={{ display: 'grid', gap: '12px', marginTop: '16px' }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="av-from" className="field-label">From</label>
                  <input id="av-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="av-to" className="field-label">To</label>
                  <input id="av-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
                </div>
              </div>
              {!datesOk && <p role="alert" className="field-error">Use real dates, with the end on or after the start.</p>}
              <div className="segmented" role="group" aria-label="Availability status">
                {AVAIL_STATUS.map((s) => (
                  <button key={s.value} type="button" aria-pressed={status === s.value} onClick={() => setStatus(s.value)}>{s.label}</button>
                ))}
              </div>
              <div>
                <label htmlFor="av-rate" className="field-label">Day rate (optional)</label>
                <input id="av-rate" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="18,000 INR" maxLength={50} />
              </div>
              <div><button type="submit" className="btn-primary" disabled={!datesOk}>Add window</button></div>
            </form>
          </section>
        </div>
      )}

      {confirmLive && (
        <ConfirmDialog
          title="Stop sharing live location?"
          body="Your live coordinates are removed. Your home city still matches you to calls."
          confirmLabel="Stop sharing"
          onCancel={() => setConfirmLive(false)}
          onConfirm={async () => {
            setConfirmLive(false);
            await run(() => api.clearLiveLocation(), () => setLiveOff(true));
          }}
        />
      )}
    </div>
  );
}
