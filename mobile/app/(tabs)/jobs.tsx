import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { JobRow, Job } from '../../src/components/JobRow';
import { CreateJobModal } from '../../src/components/CreateJobModal';

export default function JobsScreen() {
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
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          ListEmptyComponent={<EmptyState title="No open jobs yet" help="New postings show up here as soon as they go live." />}
        />
      )}
      <CreateJobModal visible={showCreate} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); loadJobs(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  actionRow: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  createBtn: { backgroundColor: Colors.primary, flex: 1, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center' },
  createBtnText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary, fontSize: FontSize.sm },
  secondaryBtn: { flex: 1, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center' },
  secondaryBtnText: { fontFamily: Fonts.uiMedium, color: Colors.textSecondary, fontSize: FontSize.sm },
});
