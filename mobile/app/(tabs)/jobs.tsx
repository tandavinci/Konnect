import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { JobRow, Job } from '../../src/components/JobRow';
import { CreateJobModal } from '../../src/components/CreateJobModal';

export default function JobsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    loadJobs();
  }, []);

  const loadJobs = async () => {
    try {
      const result = await api.getJobs({ status: 'OPEN' });
      setJobs(result.data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadJobs();
  }, []);

  const retry = () => {
    setLoading(true);
    loadJobs();
  };

  return (
    <View style={styles.container}>
      {user && (
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.createBtn} onPress={() => setShowCreate(true)}>
            <Text style={styles.createBtnText}>Post a job</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/crewcalls')}>
            <Text style={styles.secondaryBtnText}>Crew calls</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/teams')}>
            <Text style={styles.secondaryBtnText}>My teams</Text>
          </TouchableOpacity>
        </View>
      )}
      {loading ? (
        <SkeletonRows />
      ) : error && jobs.length === 0 ? (
        <ErrorState message={error} onRetry={retry} />
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <JobRow job={item} onPress={() => router.push(`/job/${item.id}`)} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={<EmptyState title="No open jobs yet" help="New postings show up here as soon as they go live." />}
        />
      )}
      <CreateJobModal visible={showCreate} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); loadJobs(); }} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  actionRow: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  createBtn: { backgroundColor: c.primary, flex: 1, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center' },
  createBtnText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.sm },
  secondaryBtn: { flex: 1, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center' },
  secondaryBtnText: { fontFamily: Fonts.uiMedium, color: c.textMuted, fontSize: FontSize.sm },
}));
