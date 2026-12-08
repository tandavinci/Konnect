'use client';
import { useState } from 'react';
import { CrewCall, CrewCallInput, Urgency } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { addDays, isoDate, isValidIsoDate, rateNumber, toInputDate } from '@/lib/dates';
import CraftSelect, { CraftsByDepartment } from './CraftSelect';
import TagInput from './TagInput';

const URGENCY: { value: Urgency; label: string }[] = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'normal', label: 'Normal' },
  { value: 'planned', label: 'Planned' },
];

/** Shared by Post a crew call and Edit crew call. Sections follow how a call sheet reads. */
export default function CrewCallForm({
  crafts, initial, submitLabel, onSubmit, onCancel,
}: {
  crafts: CraftsByDepartment;
  initial?: CrewCall;
  submitLabel: string;
  onSubmit: (input: CrewCallInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [craftId, setCraftId] = useState<number | null>(initial?.target_craft_id ?? null);
  const [urgency, setUrgency] = useState<Urgency>(initial?.urgency || 'normal');
  const [description, setDescription] = useState(initial?.description || '');
  const [skills, setSkills] = useState<string[]>(initial?.required_skills || []);
  const [gear, setGear] = useState<string[]>(initial?.required_equipment || []);
  const [start, setStart] = useState(initial ? toInputDate(initial.start_date) : isoDate(addDays(new Date(), 1)));
  const [end, setEnd] = useState(initial ? toInputDate(initial.end_date) : isoDate(addDays(new Date(), 3)));
  const [city, setCity] = useState(initial?.location_city || '');
  const [state, setState] = useState(initial?.location_state || '');
  const [radius, setRadius] = useState(initial?.radius_km || 25);
  const [pin, setPin] = useState(false);
  const initialRate = rateNumber(initial?.day_rate);
  const [rate, setRate] = useState(initialRate);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [tried, setTried] = useState(false);

  const problems: Record<string, string> = {};
  if (title.trim().length < 3) problems.title = 'Give the call a title of at least 3 characters.';
  if (craftId == null) problems.craft = 'Pick the craft you need.';
  if (!isValidIsoDate(start)) problems.start = 'Pick a start date.';
  if (!isValidIsoDate(end)) problems.end = 'Pick a wrap date.';
  else if (isValidIsoDate(start) && end < start) problems.end = 'The wrap date is before the start date.';
  if (!Number.isInteger(radius) || radius < 1 || radius > 500) problems.radius = 'Radius is between 1 and 500 km.';
  const valid = Object.keys(problems).length === 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setFormError('');
    if (!valid) return;
    setBusy(true);
    try {
      const input: CrewCallInput = {
        title: title.trim(),
        description: description.trim() || undefined,
        target_craft_id: craftId!,
        required_skills: skills,
        required_equipment: gear,
        start_date: start,
        end_date: end,
        location_city: city.trim() || undefined,
        location_state: state.trim() || undefined,
        radius_km: radius,
        urgency,
      };
      // Keep the poster's original wording unless they changed the number.
      if (rate !== initialRate || !initial) {
        if (rate > 0) input.day_rate = `${rate.toLocaleString('en-IN')} INR`;
      } else if (initial?.day_rate) {
        input.day_rate = initial.day_rate;
      }
      if (pin) {
        if (!navigator.geolocation) {
          setFormError("This browser can't share a location. Turn off \"Pin to my location\" to continue.");
          return;
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 }),
        ).catch(() => null);
        if (!pos) {
          setFormError('Location was blocked or timed out. Turn off "Pin to my location" or allow it in the browser.');
          return;
        }
        input.latitude = pos.coords.latitude;
        input.longitude = pos.coords.longitude;
      }
      await onSubmit(input);
    } catch (err) {
      setFormError(errorText(err, "Couldn't save the crew call. Check the details and try again."));
    } finally {
      setBusy(false);
    }
  }

  const err = (key: string) => (tried && problems[key] ? <p className="field-error" role="alert">{problems[key]}</p> : null);

  return (
    <form onSubmit={submit} noValidate style={{ display: 'grid', gap: '36px', maxWidth: '640px' }}>
      <fieldset style={{ border: 0, display: 'grid', gap: '14px' }}>
        <legend style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', marginBottom: '14px' }}>The job</legend>
        <div>
          <label htmlFor="cc-title" className="field-label">Title</label>
          <input id="cc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Focus puller, 3-day commercial shoot" maxLength={255} autoFocus />
          {err('title')}
        </div>
        <div>
          <CraftSelect id="cc-craft" label="Craft needed" departments={crafts} value={craftId} onChange={setCraftId} />
          {err('craft')}
        </div>
        <div>
          <span className="field-label" id="cc-urgency-label">How soon</span>
          <div className="segmented" role="group" aria-labelledby="cc-urgency-label">
            {URGENCY.map((u) => (
              <button key={u.value} type="button" aria-pressed={urgency === u.value} onClick={() => setUrgency(u.value)}>{u.label}</button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="cc-desc" className="field-label">Details (optional)</label>
          <textarea id="cc-desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Call time, wrap, what the day looks like" maxLength={5000} style={{ resize: 'vertical' }} />
        </div>
      </fieldset>

      <fieldset style={{ border: 0, display: 'grid', gap: '14px' }}>
        <legend style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', marginBottom: '14px' }}>What they bring</legend>
        <TagInput id="cc-skills" label="Skills" tags={skills} onChange={setSkills} placeholder="Steadicam, anamorphic" />
        <TagInput id="cc-gear" label="Gear" tags={gear} onChange={setGear} placeholder="Own camera package, wireless follow focus" />
      </fieldset>

      <fieldset style={{ border: 0, display: 'grid', gap: '14px' }}>
        <legend style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', marginBottom: '14px' }}>When and where</legend>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
          <div>
            <label htmlFor="cc-start" className="field-label">Start</label>
            <input id="cc-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            {err('start')}
          </div>
          <div>
            <label htmlFor="cc-end" className="field-label">Wrap</label>
            <input id="cc-end" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            {err('end')}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
          <div>
            <label htmlFor="cc-city" className="field-label">City</label>
            <input id="cc-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai" maxLength={100} />
          </div>
          <div>
            <label htmlFor="cc-state" className="field-label">State</label>
            <input id="cc-state" value={state} onChange={(e) => setState(e.target.value)} placeholder="Maharashtra" maxLength={100} />
          </div>
        </div>
        <div>
          <label htmlFor="cc-radius" className="field-label">Search radius (km)</label>
          <input id="cc-radius" type="number" min={1} max={500} step={5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} />
          {err('radius')}
        </div>
        <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '14px' }}>
          <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} style={{ width: 'auto', marginTop: '4px' }} />
          <span>
            Pin to my current location
            <span className="muted" style={{ display: 'block', fontSize: '13px' }}>
              Matches crew within the radius of where you are now. Off keeps the city only.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset style={{ border: 0, display: 'grid', gap: '14px' }}>
        <legend style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', marginBottom: '14px' }}>Pay</legend>
        <div>
          <label htmlFor="cc-rate" className="field-label">Day rate in INR (0 leaves it unlisted)</label>
          <input id="cc-rate" type="number" min={0} max={500000} step={500} value={rate} onChange={(e) => setRate(Math.max(0, Number(e.target.value)))} />
        </div>
      </fieldset>

      {formError && <p role="alert" className="field-error">{formError}</p>}
      {tried && !valid && <p className="muted" style={{ fontSize: '13px' }}>Fix the fields marked above, then try again.</p>}
      <div style={{ display: 'flex', gap: '12px' }}>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving' : submitLabel}</button>
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
