import React, { useState, useEffect } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, TextInput } from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { api, PACKAGE_TIERS, PackageTier } from '../../src/lib/api';
import { Segmented } from '../../src/components/form';
import { Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { NearbyUserRow, NearbyUser } from '../../src/components/NearbyUserRow';

interface Hub {
  home_city: string;
  home_state: string;
  filmmaker_count: number;
}

export default function DiscoverScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [mode, setMode] = useState<'nearby' | 'city'>('city');
  const [results, setResults] = useState<NearbyUser[]>([]);
  const [hubs, setHubs] = useState<Hub[]>([]);
  const [loading, setLoading] = useState(false);
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [tier, setTier] = useState<PackageTier | 'any'>('any');
  const [maxRate, setMaxRate] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadHubs();
  }, []);

  async function loadHubs() {
    try {
      const data = await api.getFilmHubs();
      setHubs(data || []);
    } catch {}
  }

  async function searchNearby() {
    setLoading(true);
    setHasSearched(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Location is off. Pick a city instead, or turn it on in your device settings.');
        setResults([]);
        return;
      }
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = location.coords;
      await api.updateLiveLocation(latitude, longitude);
      const result = await api.findNearby(latitude, longitude, 25, undefined, {
        tier: tier === 'any' ? undefined : tier,
        maxDayRate: maxRate ? Number(maxRate) : undefined,
      });
      setResults(result.data || []);
    } catch (err: any) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  async function searchByCity() {
    if (!city.trim() && !state.trim()) {
      setError('Enter a city or state to search.');
      return;
    }
    setLoading(true);
    setHasSearched(true);
    setError(null);
    try {
      const result = await api.searchByCity(city.trim() || undefined, state.trim() || undefined);
      setResults(result.data || []);
    } catch (err: any) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  function selectHub(hub: Hub) {
    setCity(hub.home_city);
    setState(hub.home_state);
    setMode('city');
  }

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <View style={styles.modeToggle}>
          <TouchableOpacity style={[styles.modeBtn, mode === 'city' && styles.modeBtnActive]} onPress={() => setMode('city')}>
            <Text style={[styles.modeBtnText, mode === 'city' && styles.modeBtnTextActive]}>City</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.modeBtn, mode === 'nearby' && styles.modeBtnActive]} onPress={() => setMode('nearby')}>
            <Text style={[styles.modeBtnText, mode === 'nearby' && styles.modeBtnTextActive]}>Near me (GPS)</Text>
          </TouchableOpacity>
        </View>

        {mode === 'nearby' ? (
          <View style={styles.citySearch}>
            <Segmented
              options={[{ value: 'any' as const, label: 'Any' }, ...PACKAGE_TIERS.map((t) => ({ value: t.value, label: t.label }))]}
              value={tier}
              onChange={setTier}
            />
            <TextInput style={styles.input} placeholder="Max day rate, e.g. 50000" placeholderTextColor={colors.textMuted} value={maxRate} onChangeText={(v) => setMaxRate(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} />
            <TouchableOpacity style={styles.searchBtn} onPress={searchNearby} disabled={loading}>
              <Text style={styles.searchBtnText}>{loading ? 'Locating...' : 'Find crew within 25 km'}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.citySearch}>
            <TextInput style={styles.input} placeholder="City, e.g. Mumbai" placeholderTextColor={colors.textMuted} value={city} onChangeText={setCity} returnKeyType="next" />
            <TextInput style={styles.input} placeholder="State, e.g. Maharashtra" placeholderTextColor={colors.textMuted} value={state} onChangeText={setState} returnKeyType="search" onSubmitEditing={searchByCity} />
            <TouchableOpacity style={styles.searchBtn} onPress={searchByCity} disabled={loading}>
              <Text style={styles.searchBtnText}>{loading ? 'Searching...' : 'Search'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {!hasSearched && hubs.length > 0 && (
          <View style={styles.hubsSection}>
            <Text style={styles.hubsTitle}>FILM HUBS</Text>
            <View style={styles.hubsList}>
              {hubs.slice(0, 8).map((hub) => (
                <TouchableOpacity key={`${hub.home_city}-${hub.home_state}`} style={styles.hubChip} onPress={() => selectHub(hub)}>
                  <Text style={styles.hubChipText}>{hub.home_city} ({hub.filmmaker_count})</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </View>

      {loading ? (
        <SkeletonRows count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={mode === 'nearby' ? searchNearby : searchByCity} />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <NearbyUserRow user={item} onPress={() => router.push(`/user/${item.id}`)} />}
          ListEmptyComponent={hasSearched ? <EmptyState title={mode === 'nearby' && (tier !== 'any' || maxRate) ? 'No crew with that package nearby' : 'Nobody found here yet'} help={mode === 'nearby' && (tier !== 'any' || maxRate) ? 'Clear the package filter or raise the day rate.' : 'Try a nearby city or a wider search.'} /> : undefined}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  controls: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  modeToggle: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  modeBtn: { flex: 1, paddingVertical: Spacing.md, borderRadius: BorderRadius.md, alignItems: 'center', borderWidth: 1, borderColor: c.border },
  modeBtnActive: { backgroundColor: c.navy, borderColor: c.navy },
  modeBtnText: { fontFamily: Fonts.uiMedium, color: c.textMuted, fontSize: FontSize.md },
  modeBtnTextActive: { color: c.onNavy },
  searchBtn: { backgroundColor: c.primary, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center' },
  searchBtnText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.md },
  citySearch: { gap: Spacing.md },
  input: { fontFamily: Fonts.ui, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: c.text, fontSize: FontSize.md },
  hubsSection: { marginTop: Spacing.lg },
  hubsTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.textMuted, marginBottom: Spacing.sm },
  hubsList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  hubChip: { borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderWidth: 1, borderColor: c.border },
  hubChipText: { fontFamily: Fonts.ui, color: c.text, fontSize: FontSize.sm },
}));
