import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  Alert,
} from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

interface NearbyUser {
  id: string;
  full_name: string;
  total_raves: number;
  craft_name: string;
  home_city: string;
  home_state: string;
  distance_km?: number;
}

interface Hub {
  home_city: string;
  home_state: string;
  filmmaker_count: number;
}

export default function DiscoverScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<'nearby' | 'city'>('nearby');
  const [results, setResults] = useState<NearbyUser[]>([]);
  const [hubs, setHubs] = useState<Hub[]>([]);
  const [loading, setLoading] = useState(false);
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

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
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location access is needed to find nearby filmmakers. Please enable it in Settings.');
        setLoading(false);
        return;
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const { latitude, longitude } = location.coords;

      // Update live location on backend
      await api.updateLiveLocation(latitude, longitude);

      // Search nearby
      const result = await api.findNearby(latitude, longitude, 25);
      setResults(result.data || []);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to get location');
    } finally {
      setLoading(false);
    }
  }

  async function searchByCity() {
    if (!city.trim() && !state.trim()) {
      Alert.alert('Error', 'Enter a city or state to search');
      return;
    }
    setLoading(true);
    setHasSearched(true);
    try {
      const result = await api.searchByCity(city.trim() || undefined, state.trim() || undefined);
      setResults(result.data || []);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Search failed');
    } finally {
      setLoading(false);
    }
  }

  function selectHub(hub: Hub) {
    setCity(hub.home_city);
    setState(hub.home_state);
    setMode('city');
  }

  const renderItem = ({ item }: { item: NearbyUser }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push(`/user/${item.id}`)}
      activeOpacity={0.7}
    >
      <View style={styles.avatar} />
      <View style={styles.cardContent}>
        <Text style={styles.name}>{item.full_name}</Text>
        <View style={styles.badges}>
          {item.craft_name && <Text style={styles.badge}>{item.craft_name}</Text>}
          <Text style={[styles.badge, styles.raveBadge]}>{item.total_raves} Raves</Text>
          {item.distance_km != null && (
            <Text style={styles.badge}>{item.distance_km.toFixed(1)} km</Text>
          )}
          {!item.distance_km && item.home_city && (
            <Text style={styles.badge}>{item.home_city}</Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {/* Mode Toggle */}
      <View style={styles.modeToggle}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'nearby' && styles.modeBtnActive]}
          onPress={() => setMode('nearby')}
        >
          <Text style={[styles.modeBtnText, mode === 'nearby' && styles.modeBtnTextActive]}>Nearby (GPS)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'city' && styles.modeBtnActive]}
          onPress={() => setMode('city')}
        >
          <Text style={[styles.modeBtnText, mode === 'city' && styles.modeBtnTextActive]}>Search City</Text>
        </TouchableOpacity>
      </View>

      {/* Search Controls */}
      {mode === 'nearby' ? (
        <TouchableOpacity style={styles.searchBtn} onPress={searchNearby} disabled={loading}>
          <Text style={styles.searchBtnText}>{loading ? 'Locating...' : 'Find Nearby Filmmakers'}</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.citySearch}>
          <TextInput
            style={styles.input}
            placeholder="City"
            placeholderTextColor={Colors.textSecondary}
            value={city}
            onChangeText={setCity}
          />
          <TextInput
            style={styles.input}
            placeholder="State"
            placeholderTextColor={Colors.textSecondary}
            value={state}
            onChangeText={setState}
          />
          <TouchableOpacity style={styles.searchBtn} onPress={searchByCity} disabled={loading}>
            <Text style={styles.searchBtnText}>{loading ? 'Searching...' : 'Search'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Film Hubs (shown before searching) */}
      {!hasSearched && hubs.length > 0 && (
        <View style={styles.hubsSection}>
          <Text style={styles.hubsTitle}>Popular Film Hubs</Text>
          <View style={styles.hubsList}>
            {hubs.slice(0, 8).map((hub) => (
              <TouchableOpacity
                key={`${hub.home_city}-${hub.home_state}`}
                style={styles.hubChip}
                onPress={() => selectHub(hub)}
              >
                <Text style={styles.hubChipText}>{hub.home_city} ({hub.filmmaker_count})</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* Results */}
      {loading ? (
        <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            hasSearched ? (
              <Text style={styles.emptyText}>No filmmakers found. Try a different location.</Text>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, padding: Spacing.lg },
  modeToggle: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  modeBtn: {
    flex: 1,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modeBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  modeBtnText: { color: Colors.textSecondary, fontWeight: '500', fontSize: FontSize.md },
  modeBtnTextActive: { color: '#FFF' },
  searchBtn: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  searchBtnText: { color: '#FFF', fontWeight: '600', fontSize: FontSize.md },
  citySearch: { gap: Spacing.md, marginBottom: Spacing.sm },
  input: {
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
  },
  hubsSection: { marginBottom: Spacing.lg },
  hubsTitle: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textSecondary, marginBottom: Spacing.sm },
  hubsList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  hubChip: {
    backgroundColor: Colors.surfaceLight,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  hubChipText: { color: Colors.textSecondary, fontSize: FontSize.sm },
  list: { paddingBottom: 20 },
  card: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: Colors.surfaceLight, marginRight: Spacing.md },
  cardContent: { flex: 1 },
  name: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textPrimary },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.xs },
  badge: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceLight,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  raveBadge: { backgroundColor: 'rgba(108,99,255,0.15)', color: Colors.primary },
  emptyText: { color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.xxl },
});
