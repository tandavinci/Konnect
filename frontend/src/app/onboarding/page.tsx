'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import { SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';
import CraftSelect, { craftLabel, useCrafts } from '@/components/CraftSelect';
import InterestChips from '@/components/InterestChips';

const STEPS = ['What brings you here', 'Your craft', 'Your interests', 'Home base', 'Nearby calls'];
const INTENTS: { value: 'crew' | 'recruiter' | 'both'; label: string; help: string }[] = [
  { value: 'crew', label: 'Find work', help: 'Show me crew calls, jobs and people hiring in my craft.' },
  { value: 'recruiter', label: 'Find crew', help: 'Show me talent for the calls and jobs I post.' },
  { value: 'both', label: 'Both', help: 'I hire and I get hired.' },
];

export default function OnboardingPage() {
  return (
    <RequireAuth what="set up your profile">
      <Onboarding />
    </RequireAuth>
  );
}

function Onboarding() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const { departments, loading, error, reload } = useCrafts();
  const [step, setStep] = useState(0);
  const [intent, setIntent] = useState<'crew' | 'recruiter' | 'both'>('both');
  const [interestIds, setInterestIds] = useState<number[]>([]);
  const [alreadyPicked, setAlreadyPicked] = useState(false);
  const [primary, setPrimary] = useState<number | null>(null);
  const [secondary, setSecondary] = useState<number | null>(null);
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [live, setLive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');

  // Prefill from what is already saved so this doubles as "change craft and home base".
  useEffect(() => {
    api.getMe().then((me) => {
      if (me.primary_craft_id) setPrimary(me.primary_craft_id);
      if (me.secondary_craft_id) setSecondary(me.secondary_craft_id);
      if (me.home_city) setCity(me.home_city);
      if (me.home_state) setState(me.home_state);
      if (me.settings?.intent) setIntent(me.settings.intent);
      setAlreadyPicked(!!me.settings?.interests_completed_at);
    }).catch(() => {});
    api.getMyInterests().then((mine) => setInterestIds(mine.map((i) => i.id))).catch(() => {});
  }, []);

  const needsPlace = !city.trim() || !state.trim();

  async function finish() {
    setSaving(true);
    setSaveError('');
    setNotice('');
    try {
      await api.updateSettings({ intent });
      if (interestIds.length >= 3) await api.setMyInterests(interestIds);
      await api.updateMyProfile({
        ...(primary != null ? { primary_craft_id: primary } : {}),
        secondary_craft_id: secondary,
        home_city: city.trim(),
        home_state: state.trim(),
      });
      let locationNote = '';
      if (live) {
        // Live location is opt-in. If the browser says no, the profile still saves.
        const pos = await new Promise<GeolocationPosition | null>((resolve) => {
          if (!navigator.geolocation) return resolve(null);
          navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 10000 });
        });
        if (pos) {
          try { await api.updateLiveLocation(pos.coords.latitude, pos.coords.longitude); } catch { locationNote = 'live'; }
        } else {
          locationNote = 'live';
        }
      } else {
        try { await api.clearLiveLocation(); } catch { /* nothing stored to clear */ }
      }
      await refreshUser();
      if (locationNote) {
        setNotice('Profile saved. Live location was not shared. You can turn it on again from Edit profile.');
        setSaving(false);
        return;
      }
      router.push('/crewcalls');
    } catch (err) {
      setSaveError(errorText(err, "Couldn't save your profile. Try again."));
      setSaving(false);
    }
  }

  // Leaving early still counts as a skip, so the picker does not come back on every page.
  async function leave() {
    if (!alreadyPicked && interestIds.length < 3) { try { await api.skipInterests(); await refreshUser(); } catch { /* the nudge will ask again */ } }
    router.push('/crewcalls');
  }

  return (
    <div className="container page" style={{ maxWidth: '620px' }}>
      <p className="meta" style={{ color: 'var(--link)', fontWeight: 600, letterSpacing: '0.06em' }}>STEP {step + 1} OF {STEPS.length}</p>
      <h1 style={{ marginTop: '4px', marginBottom: '24px' }}>{STEPS[step]}</h1>

      {loading ? (
        <SkeletonRows count={3} label="Loading the craft list" />
      ) : error || !departments ? (
        <ErrorState message={error || "Couldn't load the craft list. Try again."} onRetry={reload} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (step < STEPS.length - 1) setStep(step + 1);
            else finish();
          }}
          style={{ display: 'grid', gap: '18px' }}
        >
          {step === 0 && (
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: '10px' }}>
              <legend className="muted" style={{ marginBottom: '10px' }}>This sets what your feed leads with. You can change it later in Edit profile.</legend>
              {INTENTS.map((o) => (
                <label key={o.value} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '12px 0', borderTop: '1px solid var(--border)', cursor: 'pointer' }}>
                  <input type="radio" name="intent" value={o.value} checked={intent === o.value} onChange={() => setIntent(o.value)} style={{ width: 'auto', marginTop: '4px' }} />
                  <span style={{ fontWeight: 600 }}>{o.label}<span className="muted" style={{ display: 'block', fontWeight: 400, fontSize: '14px' }}>{o.help}</span></span>
                </label>
              ))}
            </fieldset>
          )}
          {step === 1 && (
            <>
              <p className="muted">Producers match crew calls to your craft. Pick the one you get hired for most.</p>
              <CraftSelect id="ob-primary" label="Primary craft" departments={departments} value={primary} onChange={setPrimary} />
              <CraftSelect id="ob-secondary" label="Second craft (optional)" departments={departments} value={secondary} onChange={setSecondary} emptyLabel="None" />
            </>
          )}
          {step === 2 && (
            <>
              <p className="muted">Pick 3 to 10. Your feed starts from these. Add skills later so we can match calls: <a href="/profile/edit" className="btn-link">edit profile</a>.</p>
              <InterestChips selected={interestIds} onChange={setInterestIds} />
              <div>
                <button type="button" className="btn-link" onClick={async () => { try { if (!alreadyPicked) await api.skipInterests(); } catch { /* ignore */ } setStep(3); }}>Skip for now</button>
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <p className="muted">Your home base decides which crew calls reach you when you are not sharing live location.</p>
              <div>
                <label htmlFor="ob-city" className="field-label">City</label>
                <input id="ob-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai" maxLength={100} autoFocus />
              </div>
              <div>
                <label htmlFor="ob-state" className="field-label">State</label>
                <input id="ob-state" value={state} onChange={(e) => setState(e.target.value)} placeholder="Maharashtra" maxLength={100} />
              </div>
            </>
          )}
          {step === 4 && (
            <>
              <p className="muted">Share live location to get crew calls near where you are today. Turn it off any time in Edit profile.</p>
              <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '14px' }}>
                <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} style={{ width: 'auto', marginTop: '4px' }} />
                <span>
                  Share my live location
                  <span className="muted" style={{ display: 'block', fontSize: '13px' }}>The browser will ask for permission. It is used only to match you with calls inside their radius.</span>
                </span>
              </label>
              <hr className="divider" style={{ margin: '8px 0' }} />
              <p style={{ fontWeight: 500 }}>
                {craftLabel(departments, primary) || 'No craft chosen yet'}
                {secondary != null && ` + ${craftLabel(departments, secondary)}`}
              </p>
              <p style={{ fontWeight: 500 }}>{!needsPlace ? `${city.trim()}, ${state.trim()}` : 'No home base yet'}</p>
            </>
          )}

          {saveError && <p role="alert" className="field-error">{saveError}</p>}
          {notice && (
            <p role="status" className="muted">
              {notice} <button type="button" className="btn-link" onClick={() => router.push('/crewcalls')}>Continue</button>
            </p>
          )}

          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            {step > 0 && <button type="button" className="btn-secondary" onClick={() => setStep(step - 1)}>Back</button>}
            {step < STEPS.length - 1 ? (
              <button type="submit" className="btn-primary" disabled={(step === 1 && primary == null) || (step === 2 && interestIds.length < 3) || (step === 3 && needsPlace)}>Next</button>
            ) : (
              <button type="submit" className="btn-primary" disabled={saving || needsPlace}>{saving ? 'Saving' : 'Finish'}</button>
            )}
            <button type="button" className="btn-link" onClick={leave} style={{ marginLeft: 'auto' }}>Skip for now</button>
          </div>
        </form>
      )}
    </div>
  );
}
