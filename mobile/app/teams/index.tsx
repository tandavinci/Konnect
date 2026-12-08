import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { Colors, Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ListRow } from '../../src/components/ListRow';
import { ScreenHeader } from '../../src/components/ScreenHeader';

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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadTeams(); }, []);

  const loadTeams = async () => {
    try {
      const data = await api.getTeams();
      setTeams(data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => { setRefreshing(true); loadTeams(); }, []);
  const retry = () => { setLoading(true); loadTeams(); };

  const header = <ScreenHeader title="My teams" />;
  if (loading) return <View style={styles.container}>{header}<SkeletonRows count={3} /></View>;
  if (error && teams.length === 0) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={retry} /></View>;

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={teams}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ListRow onPress={() => router.push(`/teams/${item.id}`)}>
            <View style={styles.top}>
              <Text style={styles.teamName}>{item.name}</Text>
              {item.last_message_at && <Text style={styles.time}>{new Date(item.last_message_at).toLocaleDateString()}</Text>}
            </View>
            <Text style={styles.role}>{item.my_role} · {item.member_count} members</Text>
            {item.last_message && <Text style={styles.lastMsg} numberOfLines={1}>{item.last_message}</Text>}
          </ListRow>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        ListEmptyComponent={
          <EmptyState
            title="No teams yet"
            help="Accept a crew call or start a team from one."
            actionLabel="Browse crew calls"
            onAction={() => router.push('/crewcalls')}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  teamName: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: Colors.textPrimary, flex: 1 },
  time: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary, marginLeft: Spacing.sm },
  role: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  lastMsg: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textPrimary, marginTop: Spacing.xs },
});
