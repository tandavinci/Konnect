import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { api, Team } from '../../src/lib/api';
import { Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ListRow } from '../../src/components/ListRow';

/** Make tab: the teams you can work in. Each opens its own workspace. */
export default function MakeTab() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setTeams((await api.getTeams()) || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error && !teams) return <View style={styles.container}><ErrorState message={error} onRetry={load} /></View>;
  if (!teams) return <View style={styles.container}><SkeletonRows count={3} /></View>;
  return (
    <View style={styles.container}>
      <FlatList
        data={teams}
        keyExtractor={(t) => t.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />}
        ListHeaderComponent={<Text style={styles.intro}>Channels, tasks, the shoot schedule, call sheets, files and calls for each team you are on.</Text>}
        ListEmptyComponent={
          <EmptyState title="No team to work in yet" help="Make opens once you are on a team. A team forms when a producer accepts applicants on a crew call." actionLabel="Browse crew calls" onAction={() => router.push('/crewcalls')} />
        }
        renderItem={({ item }) => (
          <ListRow onPress={() => router.push({ pathname: '/make/[teamId]', params: { teamId: item.id } } as any)}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.meta}>{item.my_role} · {item.member_count} members</Text>
          </ListRow>
        )}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  intro: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, padding: Spacing.lg, lineHeight: 18 },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: c.text },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
}));
