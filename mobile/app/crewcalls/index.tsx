import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { api, CrewCall } from '../../src/lib/api';
import { Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ListRow } from '../../src/components/ListRow';
import { ScreenHeader } from '../../src/components/ScreenHeader';

export default function CrewCallsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [calls, setCalls] = useState<CrewCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadCalls(); }, []);

  const loadCalls = async () => {
    try {
      const result = await api.getCrewCalls({ status: 'OPEN' });
      setCalls(result.data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => { setRefreshing(true); loadCalls(); }, []);
  const retry = () => { setLoading(true); loadCalls(); };

  const header = (
    <ScreenHeader
      title="Crew calls"
      headerRight={() => (
        <View style={{ flexDirection: 'row' }}>
          <TouchableOpacity onPress={() => router.push('/applications')} style={styles.headerBtn}><Text style={styles.headerBtnText}>Applied</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/crewcalls/new')} style={styles.headerBtn}><Text style={[styles.headerBtnText, { color: colors.link }]}>Post</Text></TouchableOpacity>
        </View>
      )}
    />
  );
  if (loading) return <View style={styles.container}>{header}<SkeletonRows /></View>;
  if (error && calls.length === 0) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={retry} /></View>;

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={calls}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ListRow onPress={() => router.push(`/crewcalls/${item.id}`)}>
            <Text style={styles.craft}>
              {item.target_craft.toUpperCase()}
              {item.urgency === 'urgent' ? <Text style={styles.urgent}>  URGENT</Text> : null}
            </Text>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.subtitle}>{item.poster_name}</Text>
            <Text style={styles.meta}>
              {[
                new Date(item.start_date).toLocaleDateString() + ' to ' + new Date(item.end_date).toLocaleDateString(),
                item.location_city,
                item.day_rate ? item.day_rate + '/day' : null,
                item.shift_hours ? `${item.shift_hours}h day` : null,
                item.project_type,
              ].filter(Boolean).join(' · ')}
            </Text>
            {item.required_skills && item.required_skills.length > 0 && (
              <Text style={styles.skills}>{item.required_skills.slice(0, 3).join(' · ')}</Text>
            )}
            <Text style={styles.appCount}>{item.application_count} applications</Text>
          </ListRow>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListEmptyComponent={<EmptyState title="No open crew calls" help="When a production needs crew on short notice, it shows up here." actionLabel="Post a crew call" onAction={() => router.push('/crewcalls/new')} />}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  headerBtn: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs },
  headerBtnText: { fontFamily: Fonts.uiBold, fontSize: FontSize.md, color: c.text },
  craft: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.link, marginBottom: 2 },
  urgent: { color: c.error },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: c.text },
  subtitle: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.text, marginTop: Spacing.sm },
  skills: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted, marginTop: Spacing.xs },
  appCount: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted, marginTop: Spacing.sm },
}));
