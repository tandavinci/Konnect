'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';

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
}

export default function DiscoverPage() {
  const { user } = useAuth();
  const [results, setResults] = useState<NearbyUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'nearby' | 'city'>('city');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [radiusKm, setRadiusKm] = useState(25);
  const [hubs, setHubs] = useState<{ home_city: string; home_state: string; filmmaker_count: number }[]>([]);

  useEffect(() => {
    loadHubs();
  }, []);

  async function loadHubs() {
    try {
      const data = await api.getFilmHubs();
      setHubs(data || []);
    } catch (err) {
      console.error('Failed to load hubs:', err);
    }
  }

  async function searchByCity() {
    if (!city && !state) return;
    setLoading(true);
    try {
      const result = await api.searchByCity(city || undefined, state || undefined);
      setResults(result.data || []);
    } catch (err) {
      console.error('Search failed:', err);
    } finally {
      setLoading(false);
    }
  }

  async function searchNearby() {
    setLoading(true);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject);
      });

      const { latitude, longitude } = position.coords;

      // Also update live location on backend
      await api.updateLiveLocation(latitude, longitude);

      const result = await api.findNearby(latitude, longitude, radiusKm);
      setResults(result.data || []);
    } catch (err: any) {
      if (err.code === 1) {
        alert('Location access denied. Please enable location permissions.');
      } else {
        console.error('Nearby search failed:', err);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container" style={{ padding: '40px 20px' }}>
      <header style={{ marginBottom: '32px' }}>
        <h1>Discover Crew</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Find filmmakers near you or in any city</p>
      </header>

      {/* Mode Toggle */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '24px' }}>
        <button className={mode === 'city' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMode('city')}>Search by City</button>
        <button className={mode === 'nearby' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMode('nearby')}>Nearby (GPS)</button>
      </div>

      {/* Search Controls */}
      {mode === 'city' ? (
        <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City (e.g., Mumbai)" style={{ flex: 1, minWidth: '150px' }} />
          <input value={state} onChange={(e) => setState(e.target.value)} placeholder="State (e.g., Maharashtra)" style={{ flex: 1, minWidth: '150px' }} />
          <button className="btn-primary" onClick={searchByCity} disabled={loading}>
            {loading ? 'Searching...' : 'Search'}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', alignItems: 'center' }}>
          <label style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Radius:</label>
          <select value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))} style={{ width: 'auto' }}>
            <option value={5}>5 km</option>
            <option value={10}>10 km</option>
            <option value={25}>25 km</option>
            <option value={50}>50 km</option>
            <option value={100}>100 km</option>
          </select>
          <button className="btn-primary" onClick={searchNearby} disabled={loading}>
            {loading ? 'Locating...' : 'Find Nearby'}
          </button>
        </div>
      )}

      {/* Popular Film Hubs */}
      {results.length === 0 && !loading && hubs.length > 0 && (
        <div style={{ marginBottom: '32px' }}>
          <h3 style={{ marginBottom: '12px', color: 'var(--text-secondary)' }}>Popular Film Hubs</h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {hubs.map((hub) => (
              <button
                key={`${hub.home_city}-${hub.home_state}`}
                className="btn-secondary"
                style={{ fontSize: '13px', padding: '6px 12px' }}
                onClick={() => { setCity(hub.home_city); setState(hub.home_state); setMode('city'); }}
              >
                {hub.home_city}, {hub.home_state} ({hub.filmmaker_count})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {loading ? (
        <p>Searching...</p>
      ) : (
        <div style={{ display: 'grid', gap: '16px' }}>
          {results.map((person) => (
            <Link key={person.id} href={`/profile/${person.id}`} style={{ textDecoration: 'none' }}>
              <div className="card" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'var(--surface-light)', flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <h3>{person.full_name}</h3>
                  <div style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                    {person.craft_name && <span className="badge">{person.craft_name}</span>}
                    <span className="badge badge-rave">{person.total_raves} Raves</span>
                    {person.distance_km !== undefined && (
                      <span className="badge">{person.distance_km.toFixed(1)} km away</span>
                    )}
                  </div>
                </div>
              </div>
            </Link>
          ))}

          {results.length === 0 && !loading && city && (
            <p style={{ color: 'var(--text-secondary)' }}>No filmmakers found. Try a different location or broader search.</p>
          )}
        </div>
      )}
    </div>
  );
}
