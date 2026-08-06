import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  ActivityIndicator, RefreshControl,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

interface Team {
  id: string;
  name: string;
  my_role: string;
  member_count: number;
  last_message: string | null;
  last_message_at: string | null;
  project_start: string | null;
  location: string | null;
}

export default function TeamsScreen() {
  const router = useRouter();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { loadTeams(); }, []);

  const loadTeams = async () => {
    try {
      const data = await api.getTeams();
      setTeams(data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); setRefreshing(false); }
  };

  const onRefresh = useCallback(() => { setRefreshing(true); loadTeams(); }, []);

  const renderItem = ({ item }: { item: Team }) => (
    <TouchableOpacity style={styles.card} onPress={() => router.push(`/teams/${item.id}`)} activeOpacity={0.7}>
      <View style={styles.iconCircle}>
        <Text style={styles.iconText}>{item.name.charAt(0)}</Text>
      </View>
      <View style={styles.cardContent}>
        <Text style={styles.teamName}>{item.name}</Text>
        <Text style={styles.role}>{item.my_role} · {item.member_count} members</Text>
        {item.last_message && <Text style={styles.lastMsg} numberOfLines={1}>{item.last_message}</Text>}
      </View>
      {item.last_message_at && (
        <Text style={styles.time}>{new Date(item.last_message_at).toLocaleDateString()}</Text>
      )}
    </TouchableOpacity>
  );

  if (loading) return <View style={styles.center}><Stack.Screen options={{ title: 'My Teams' }} /><ActivityIndicator size="large" color={Colors.primary} /></View>;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'My Teams', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />
      <FlatList
        data={teams}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No teams yet</Text>
            <Text style={styles.emptySubtitle}>Apply to Crew Calls and get accepted to join a team</Text>
            <TouchableOpacity style={styles.browseBtn} onPress={() => router.push('/crewcalls')}>
              <Text style={styles.browseBtnText}>Browse Crew Calls</Text>
            </TouchableOpacity>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  list: { padding: Spacing.lg },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderRadius: BorderRadius.lg, padding: Spacing.lg, marginBottom: Spacing.md, borderWidth: 1, borderColor: Colors.border },
  iconCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center', marginRight: Spacing.md },
  iconText: { color: '#FFF', fontSize: 20, fontWeight: '700' },
  cardContent: { flex: 1 },
  teamName: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textPrimary },
  role: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  lastMsg: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.xs },
  time: { fontSize: FontSize.xs, color: Colors.textSecondary },
  emptyContainer: { alignItems: 'center', marginTop: 60, padding: Spacing.xl },
  emptyTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
  emptySubtitle: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.xs, textAlign: 'center' },
  browseBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md, marginTop: Spacing.lg },
  browseBtnText: { color: '#FFF', fontWeight: '600' },
});
