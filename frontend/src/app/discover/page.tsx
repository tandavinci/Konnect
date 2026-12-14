'use client';

import { useState, useEffect } from 'react';
import { api, PACKAGE_TIERS, PackageTier } from '@/lib/api';
import { errorText } from '@/lib/errors';
import Link from 'next/link';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';

interface NearbyUser {
  id: string;
  full_name: string;
  total_raves: number;
  craft_name: string;
  department: string;
  bio: string;
  headshot_url: string | null;
  home_city: string;
  home_state: string;
  distance_km: number;
  packages?: { id: string; tier_type: PackageTier; day_rate: number; shift_hours: number }[];
}

const RADII = [5, 10, 25, 50, 100];

export default function DiscoverPage() {
  const [results, setResults] = useState<NearbyUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const [mode, setMode] = useState<'nearby' | 'city'>('city');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [radiusKm, setRadiusKm] = useState(25);
  const [tier, setTier] = useState<PackageTier | ''>('');
  const [maxRate, setMaxRate] = useState('');
  const [hubs, setHubs] = useState<{ home_city: string; home_state: string; filmmaker_count: number }[]>([]);
  const [hubsError, setHubsError] = useState('');

  useEffect(() => {
    loadHubs();
  }, []);

  async function loadHubs() {
    setHubsError('');
    try {
      const data = await api.getFilmHubs();
      setHubs(data || []);
    } catch (err) {
      setHubsError(errorText(err, "Couldn't load film hubs."));
    }
  }

  async function searchByCity(cityArg = city, stateArg = state) {
    if (!cityArg && !stateArg) return;
    setLoading(true);
    setError('');
    setRetry(() => () => searchByCity(cityArg, stateArg));
    try {
      const result = await api.searchByCity(cityArg || undefined, stateArg || undefined);
      setResults(result.data || []);
      setSearched(true);
    } catch (err) {
      setError(errorText(err, "Couldn't search that city. Try again."));
    } finally {
      setLoading(false);
    }
  }

  async function searchNearby() {
    setLoading(true);
    setError('');
    setRetry(() => searchNearby);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!navigator.geolocation) {
          reject({ code: 2 });
          return;
        }
        navigator.geolocation.getCurrentPosition(resolve, reject);
      });
      const { latitude, longitude } = position.coords;
      await api.updateLiveLocation(latitude, longitude);
      const result = await api.findNearby(latitude, longitude, radiusKm, undefined, {
        tier: tier || undefined,
        maxDayRate: maxRate ? Number(maxRate) : undefined,
      });
      setResults(result.data || []);
      setSearched(true);
    } catch (err: any) {
      if (err && err.code === 1) {
        setError('Location is off. Pick a city instead, or turn it on in browser settings.');
        setRetry(null);
      } else if (err && typeof err.code === 'number' && !(err instanceof Error)) {
        setError("Couldn't get your location. Pick a city instead.");
        setRetry(null);
      } else {
        setError(errorText(err, "Couldn't search nearby. Try again."));
      }
    } finally {
      setLoading(false);
    }
  }

  const emptyTitle = mode === 'nearby'
    ? (tier || maxRate ? `No crew within ${radiusKm} km with that package.` : `Nobody within ${radiusKm} km yet.`)
    : `Nobody in ${city || state} yet.`;
  const emptyHelp = mode === 'nearby' ? 'Widen the radius or clear the package filter.' : 'Try the nearest film hub.';

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>Discover</h1>
          <p>Find crew in a city, or within a radius of where you are.</p>
        </div>
        <div className="segmented" role="group" aria-label="Search type">
          <button aria-pressed={mode === 'city'} onClick={() => setMode('city')}>By city</button>
          <button aria-pressed={mode === 'nearby'} onClick={() => setMode('nearby')}>Near me</button>
        </div>
      </header>

      {mode === 'city' ? (
        <form
          onSubmit={(e) => { e.preventDefault(); searchByCity(); }}
          style={{ display: 'flex', gap: '12px', marginBottom: '28px', flexWrap: 'wrap', alignItems: 'flex-end' }}
        >
          <div style={{ flex: 1, minWidth: '150px' }}>
            <label htmlFor="city" className="field-label">City</label>
            <input id="city" data-search value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai" autoComplete="off" />
          </div>
          <div style={{ flex: 1, minWidth: '150px' }}>
            <label htmlFor="state" className="field-label">State</label>
            <input id="state" value={state} onChange={(e) => setState(e.target.value)} placeholder="Maharashtra" autoComplete="off" />
          </div>
          <button type="submit" className="btn-primary" disabled={loading || (!city && !state)}>
            {loading ? 'Searching' : 'Search'}
          </button>
        </form>
      ) : (
        <div style={{ marginBottom: '28px' }}>
          <p className="field-label" id="radius-label">Radius</p>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="segmented" role="group" aria-labelledby="radius-label">
              {RADII.map((r) => (
                <button key={r} aria-pressed={radiusKm === r} onClick={() => setRadiusKm(r)}>{r} km</button>
              ))}
            </div>
            <button className="btn-primary" onClick={searchNearby} disabled={loading}>
              {loading ? 'Locating' : 'Find crew near me'}
            </button>
          </div>
          <p className="field-label" id="tier-label" style={{ marginTop: '16px' }}>Package</p>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div className="segmented" role="group" aria-labelledby="tier-label">
              <button aria-pressed={tier === ''} onClick={() => setTier('')}>Any</button>
              {PACKAGE_TIERS.map((t) => (
                <button key={t.value} aria-pressed={tier === t.value} onClick={() => setTier(t.value)}>{t.label}</button>
              ))}
            </div>
            <div>
              <label htmlFor="max-rate" className="field-label">Max day rate</label>
              <input id="max-rate" value={maxRate} onChange={(e) => setMaxRate(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={8} placeholder="50000" style={{ width: '140px' }} />
            </div>
          </div>
        </div>
      )}

      {!searched && !loading && !error && hubs.length > 0 && (
        <section style={{ marginBottom: '32px' }}>
          <h2 style={{ marginBottom: '12px', fontSize: '1.1rem' }}>Film hubs</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {hubs.map((hub) => (
              <button
                key={`${hub.home_city}-${hub.home_state}`}
                className="btn-secondary"
                style={{ fontSize: '13px', padding: '6px 12px' }}
                onClick={() => {
                  setCity(hub.home_city);
                  setState(hub.home_state);
                  setMode('city');
                  searchByCity(hub.home_city, hub.home_state);
                }}
              >
                {hub.home_city}, {hub.home_state} ({hub.filmmaker_count})
              </button>
            ))}
          </div>
        </section>
      )}
      {!searched && !loading && hubsError && hubs.length === 0 && (
        <p className="muted" style={{ marginBottom: '24px', fontSize: '14px' }}>
          {hubsError} <button className="btn-link" onClick={loadHubs}>Retry</button>
        </p>
      )}

      {loading ? (
        <SkeletonRows count={4} label="Searching" />
      ) : error ? (
        <ErrorState message={error} onRetry={retry || undefined} />
      ) : searched && results.length === 0 ? (
        <EmptyState title={emptyTitle} help={emptyHelp} />
      ) : (
        <div className="row-list" style={{ borderTop: results.length ? undefined : 'none' }}>
          {results.map((person) => (
            <Link key={person.id} href={`/profile/${person.id}`} className="row">
              <h3>{person.full_name}</h3>
              <p className="meta" style={{ marginTop: '2px' }}>
                {person.craft_name && <span>{person.craft_name}</span>}
                <span className="rave-count">{person.total_raves} Raves</span>
                {person.home_city && <span>{person.home_city}</span>}
                {person.distance_km !== undefined && <span>{person.distance_km.toFixed(1)} km away</span>}
              </p>
              {person.packages && person.packages.length > 0 && (
                <p className="meta" style={{ marginTop: '2px' }}>
                  {person.packages.map((p) => (
                    <span key={p.id}>{PACKAGE_TIERS.find((t) => t.value === p.tier_type)?.label} {p.day_rate}/day, {p.shift_hours}h</span>
                  ))}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
