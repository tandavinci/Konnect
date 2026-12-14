'use client';
import { useState } from 'react';
import { CrewCall, CrewCallInput, Perk, ProjectType, Urgency } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { addDays, isoDate, isValidIsoDate, rateNumber, toInputDate } from '@/lib/dates';
import CraftSelect, { CraftsByDepartment } from './CraftSelect';
import TagInput from './TagInput';

const URGENCY: { value: Urgency; label: string }[] = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'normal', label: 'Normal' },
  { value: 'planned', label: 'Planned' },
];
const PROJECT_TYPES: ProjectType[] = ['Commercial', 'Feature', 'Music Video', 'OTT', 'Short'];
const PERKS: { value: Perk; label: string }[] = [
  { value: 'travel', label: 'Travel covered' },
  { value: 'food', label: 'Food on set' },
  { value: 'stay', label: 'Stay provided' },
];
const MAX_QUESTIONS = 3;

/** Shared by Post a crew call and Edit crew call. Sections follow how a call sheet reads. */
export default function CrewCallForm({
  crafts, initial, submitLabel, onSubmit, onCancel,
}: {
  crafts: CraftsByDepartment;
  initial?: CrewCall;
  submitLabel: string;
  onSubmit: (input: CrewCallInput, briefFile: File | null) => Promise<void>;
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
  const [projectType, setProjectType] = useState<ProjectType | ''>(initial?.project_type || '');
  const [shift, setShift] = useState<8 | 12 | null>(initial?.shift_hours ?? null);
  const [overtime, setOvertime] = useState(initial?.overtime_policy || '');
  const [perks, setPerks] = useState<Perk[]>(initial?.perks || []);
  const [productionGear, setProductionGear] = useState<string[]>(initial?.production_gear || []);
  const [questions, setQuestions] = useState<string[]>((initial?.screening_questions || []).map((q) => q.text));
  const [briefFile, setBriefFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [tried, setTried] = useState(false);

  const problems: Record<string, string> = {};
  if (title.trim().length < 3) problems.title = 'Give the call a title of at least 3 characters.';
  if (craftId == null) problems.craft = 'Pick the craft you need.';
  if (!isValidIsoDate(start)) problems.start = 'Pick a start date.';
  if (!isValidIsoDate(end)) problems.end = 'Pick a wrap date.';
  else if (isValidIsoDate(start) && end < start) problems.end = 'The wrap date is before the start date.';
  if (questions.some((q) => q.trim().length > 0 && q.trim().length < 3)) problems.questions = 'Write each question out, at least 3 characters.';
  if (briefFile && !['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(briefFile.type)) problems.brief = 'Attach a PDF, PNG, JPEG or WebP file.';
  else if (briefFile && briefFile.size > 15 * 1024 * 1024) problems.brief = 'The file is over 15 MB.';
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
        perks,
        production_gear: productionGear,
        screening_questions: questions.map((q) => q.trim()).filter(Boolean).map((text) => ({ text })),
      };
      if (projectType) input.project_type = projectType;
      if (shift) input.shift_hours = shift;
      if (overtime.trim()) input.overtime_policy = overtime.trim();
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
      await onSubmit(input, briefFile);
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
        <TagInput id="cc-gear" label="Gear the crew owns and brings" tags={gear} onChange={setGear} placeholder="Own camera package, wireless follow focus" />
        <TagInput id="cc-pgear" label="Gear production provides" tags={productionGear} onChange={setProductionGear} placeholder="Grip truck, generator, lenses" />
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
        <legend style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', marginBottom: '14px' }}>Shift and terms</legend>
        <div>
          <label htmlFor="cc-project" className="field-label">Project format (optional)</label>
          <select id="cc-project" value={projectType} onChange={(e) => setProjectType(e.target.value as ProjectType | '')}>
            <option value="">Not specified</option>
            {PROJECT_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <span className="field-label" id="cc-shift-label">Shift length</span>
          <div className="segmented" role="group" aria-labelledby="cc-shift-label">
            <button type="button" aria-pressed={shift === 8} onClick={() => setShift(shift === 8 ? null : 8)}>8 hours</button>
            <button type="button" aria-pressed={shift === 12} onClick={() => setShift(shift === 12 ? null : 12)}>12 hours</button>
          </div>
        </div>
        <div>
          <label htmlFor="cc-overtime" className="field-label">Overtime (optional)</label>
          <textarea id="cc-overtime" rows={2} value={overtime} onChange={(e) => setOvertime(e.target.value)} placeholder="1.5x after 12 hours, paid with the day" maxLength={500} style={{ resize: 'vertical' }} />
        </div>
        <div role="group" aria-labelledby="cc-perks-label">
          <span className="field-label" id="cc-perks-label">Perks</span>
          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
            {PERKS.map((p) => (
              <label key={p.value} style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '14px' }}>
                <input
                  type="checkbox"
                  checked={perks.includes(p.value)}
                  onChange={(e) => setPerks(e.target.checked ? [...perks, p.value] : perks.filter((x) => x !== p.value))}
                  style={{ width: 'auto' }}
                />
                {p.label}
              </label>
            ))}
          </div>
        </div>
      </fieldset>
      <fieldset style={{ border: 0, display: 'grid', gap: '14px' }}>
        <legend style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', marginBottom: '6px' }}>Screening questions</legend>
        <p className="muted" style={{ fontSize: '13px' }}>Up to {MAX_QUESTIONS}. Crew answer them when they apply. Leave empty to keep one-tap apply.</p>
        {questions.map((q, i) => (
          <div key={i} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <label htmlFor={`cc-q-${i}`} className="field-label">Question {i + 1}</label>
              <input id={`cc-q-${i}`} value={q} maxLength={200} placeholder="Do you own a Ronin RS3?" onChange={(e) => setQuestions(questions.map((x, j) => (j === i ? e.target.value : x)))} />
            </div>
            <button type="button" className="btn-secondary" onClick={() => setQuestions(questions.filter((_, j) => j !== i))} aria-label={`Remove question ${i + 1}`}>Remove</button>
          </div>
        ))}
        {err('questions')}
        {questions.length < MAX_QUESTIONS && (
          <div><button type="button" className="btn-secondary" onClick={() => setQuestions([...questions, ''])}>Add a question</button></div>
        )}
      </fieldset>
      <fieldset style={{ border: 0, display: 'grid', gap: '14px' }}>
        <legend style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', marginBottom: '14px' }}>Brief file</legend>
        <div>
          <label htmlFor="cc-brief" className="field-label">Moodboard, lookbook or script sides (PDF, PNG, JPEG, WebP, up to 15 MB)</label>
          <input id="cc-brief" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setBriefFile(e.target.files?.[0] || null)} />
          {initial?.has_brief && !briefFile && <p className="muted" style={{ fontSize: '13px', marginTop: '6px' }}>Attached now: {initial.brief_file_name || 'brief file'}. Pick a new file to replace it.</p>}
          {err('brief')}
        </div>
      </fieldset>      <fieldset style={{ border: 0, display: 'grid', gap: '14px' }}>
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
