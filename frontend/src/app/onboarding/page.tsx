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

const STEPS = ['Your craft', 'Home base', 'Nearby calls'];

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
    }).catch(() => {});
  }, []);

  const needsPlace = !city.trim() || !state.trim();

  async function finish() {
    setSaving(true);
    setSaveError('');
    setNotice('');
    try {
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

  return (
    <div className="container page" style={{ maxWidth: '620px' }}>
      <p className="meta" style={{ color: 'var(--brass)', fontWeight: 600, letterSpacing: '0.06em' }}>STEP {step + 1} OF {STEPS.length}</p>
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
            <>
              <p className="muted">Producers match crew calls to your craft. Pick the one you get hired for most.</p>
              <CraftSelect id="ob-primary" label="Primary craft" departments={departments} value={primary} onChange={setPrimary} />
              <CraftSelect id="ob-secondary" label="Second craft (optional)" departments={departments} value={secondary} onChange={setSecondary} emptyLabel="None" />
            </>
          )}
          {step === 1 && (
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
          {step === 2 && (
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
              <button type="submit" className="btn-primary" disabled={(step === 0 && primary == null) || (step === 1 && needsPlace)}>Next</button>
            ) : (
              <button type="submit" className="btn-primary" disabled={saving || needsPlace}>{saving ? 'Saving' : 'Finish'}</button>
            )}
            <button type="button" className="btn-link" onClick={() => router.push('/crewcalls')} style={{ marginLeft: 'auto' }}>Skip for now</button>
          </div>
        </form>
      )}
    </div>
  );
}
