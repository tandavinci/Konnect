import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { api, CrewCallApplication } from '../src/lib/api';
import { Fonts, Spacing, FontSize } from '../src/constants/theme';
import { makeStyles } from '../src/constants/makeStyles';
import { useTheme } from '../src/context/ThemeContext';
import { SkeletonRows } from '../src/components/Skeleton';
import { EmptyState } from '../src/components/EmptyState';
import { ErrorState, errorText } from '../src/components/ErrorState';
import { ListRow } from '../src/components/ListRow';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { shortDate } from '../src/lib/dates';

const STATUS_TEXT: Record<CrewCallApplication['status'], string> = {
  pending: 'WAITING',
  accepted: 'ACCEPTED',
  rejected: 'NOT THIS TIME',
  withdrawn: 'WITHDRAWN',
};

export default function MyApplicationsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [apps, setApps] = useState<CrewCallApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setApps((await api.getMyCrewCallApplications()) || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const header = <ScreenHeader title="My applications" />;
  if (loading) return <View style={styles.container}>{header}<SkeletonRows count={4} /></View>;
  if (error && apps.length === 0) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={() => { setLoading(true); load(); }} /></View>;

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={apps}
        keyExtractor={(a) => a.id}
        renderItem={({ item }) => (
          <ListRow onPress={() => router.push(`/crewcalls/${item.crew_call_id}`)}>
            <View style={styles.top}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={[styles.status, item.status === 'accepted' && { color: colors.success }, item.status === 'rejected' && { color: colors.error }]}>
                {STATUS_TEXT[item.status]}
              </Text>
            </View>
            <Text style={styles.meta}>
              {[item.poster_name, item.start_date && item.end_date ? `${shortDate(item.start_date)} to ${shortDate(item.end_date)}` : null, item.location_city].filter(Boolean).join(' · ')}
            </Text>
            <Text style={styles.meta}>Applied {shortDate(item.applied_at)}{item.day_rate ? ` · asking ${item.day_rate}/day` : ''}</Text>
            {item.answers && item.answers.length > 0 ? <Text style={styles.meta}>Answered {item.answers.length} screening {item.answers.length === 1 ? 'question' : 'questions'}</Text> : null}
          </ListRow>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />}
        ListEmptyComponent={
          <EmptyState
            title="You haven't applied to anything"
            help="Open a crew call, send your rate and a line about your gear. Replies land here."
            actionLabel="Browse crew calls"
            onAction={() => router.push('/crewcalls')}
          />
        }
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text, flex: 1, marginRight: Spacing.sm },
  status: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.amberText },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
}));
