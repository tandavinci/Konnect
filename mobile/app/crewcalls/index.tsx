import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  ActivityIndicator, RefreshControl,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

interface CrewCall {
  id: string;
  title: string;
  target_craft: string;
  poster_name: string;
  start_date: string;
  end_date: string;
  location_city: string;
  day_rate: string | null;
  urgency: string;
  application_count: number;
  required_skills: string[];
}

export default function CrewCallsScreen() {
  const router = useRouter();
  const [calls, setCalls] = useState<CrewCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { loadCalls(); }, []);

  const loadCalls = async () => {
    try {
      const result = await api.getCrewCalls({ status: 'OPEN' });
      setCalls(result.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); setRefreshing(false); }
  };

  const onRefresh = useCallback(() => { setRefreshing(true); loadCalls(); }, []);

  const renderItem = ({ item }: { item: CrewCall }) => (
    <TouchableOpacity style={styles.card} onPress={() => router.push(`/crewcalls/${item.id}`)} activeOpacity={0.7}>
      <View style={styles.cardTop}>
        <View style={{ flex: 1 }}>
          {item.urgency === 'urgent' && <Text style={styles.urgentBadge}>URGENT</Text>}
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.subtitle}>by {item.poster_name}</Text>
        </View>
        <Text style={styles.craftBadge}>{item.target_craft}</Text>
      </View>
      <View style={styles.meta}>
        <Text style={styles.metaText}>
          {new Date(item.start_date).toLocaleDateString()} - {new Date(item.end_date).toLocaleDateString()}
        </Text>
        {item.location_city && <Text style={styles.metaText}>{item.location_city}</Text>}
        {item.day_rate && <Text style={styles.metaText}>{item.day_rate}/day</Text>}
      </View>
      {item.required_skills && item.required_skills.length > 0 && (
        <View style={styles.skills}>
          {item.required_skills.slice(0, 3).map((s, i) => (
            <Text key={i} style={styles.skillChip}>{s}</Text>
          ))}
        </View>
      )}
      <Text style={styles.appCount}>{item.application_count} applications</Text>
    </TouchableOpacity>
  );

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={Colors.primary} /></View>;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Crew Calls', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />
      <FlatList
        data={calls}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        ListEmptyComponent={<View style={styles.center}><Text style={styles.emptyText}>No open crew calls right now.</Text></View>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  list: { padding: Spacing.lg },
  card: { backgroundColor: Colors.surface, borderRadius: BorderRadius.lg, padding: Spacing.lg, marginBottom: Spacing.md, borderWidth: 1, borderColor: Colors.border },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  urgentBadge: { fontSize: 10, fontWeight: '700', color: Colors.error, backgroundColor: 'rgba(244,67,54,0.15)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start', marginBottom: 4, overflow: 'hidden' },
  title: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
  subtitle: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  craftBadge: { fontSize: FontSize.xs, color: Colors.textSecondary, backgroundColor: Colors.surfaceLight, paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.full, overflow: 'hidden' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.md },
  metaText: { fontSize: FontSize.xs, color: Colors.textSecondary },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm },
  skillChip: { fontSize: FontSize.xs, color: Colors.primary, backgroundColor: 'rgba(108,99,255,0.12)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, overflow: 'hidden' },
  appCount: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.sm },
  emptyText: { color: Colors.textSecondary, fontSize: FontSize.md, textAlign: 'center' },
});
