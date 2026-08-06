import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

interface Job {
  id: string;
  title: string;
  description: string;
  status: string;
  poster_name: string;
  poster_raves: number;
  target_craft: string;
  department: string;
  comment_count: number;
  created_at: string;
}

export default function JobsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    loadJobs();
  }, []);

  const loadJobs = async () => {
    try {
      const result = await api.getJobs({ status: 'OPEN' });
      setJobs(result.data || []);
    } catch (err) {
      console.error('Jobs load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadJobs();
  }, []);

  const renderItem = ({ item }: { item: Job }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push(`/job/${item.id}`)}
      activeOpacity={0.7}
    >
      <View style={styles.cardTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.jobTitle}>{item.title}</Text>
          <Text style={styles.poster}>by {item.poster_name} ({item.poster_raves} Raves)</Text>
        </View>
        {item.target_craft && <Text style={styles.craftBadge}>{item.target_craft}</Text>}
      </View>
      <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>
      <View style={styles.cardFooter}>
        <Text style={styles.footerText}>{item.comment_count} pitches</Text>
        <Text style={styles.footerText}>{new Date(item.created_at).toLocaleDateString()}</Text>
      </View>
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {user && (
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.createBtn} onPress={() => setShowCreate(true)}>
            <Text style={styles.createBtnText}>+ Post a Job</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/crewcalls')}>
            <Text style={styles.secondaryBtnText}>Crew Calls</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/teams')}>
            <Text style={styles.secondaryBtnText}>My Teams</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={jobs}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        ListEmptyComponent={
          <View style={styles.center}><Text style={styles.emptyText}>No open jobs yet.</Text></View>
        }
      />

      <CreateJobModal visible={showCreate} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); loadJobs(); }} />
    </View>
  );
}

function CreateJobModal({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [craftId, setCraftId] = useState(3);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!title.trim() || !description.trim()) {
      Alert.alert('Error', 'Please fill in title and description');
      return;
    }
    setSubmitting(true);
    try {
      await api.createJob({ title: title.trim(), description: description.trim(), target_craft_id: craftId });
      setTitle('');
      setDescription('');
      onCreated();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create job');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <KeyboardAvoidingView style={modalStyles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={modalStyles.content} keyboardShouldPersistTaps="handled">
          <View style={modalStyles.header}>
            <Text style={modalStyles.headerTitle}>Post a Job</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={modalStyles.cancel}>Cancel</Text>
            </TouchableOpacity>
          </View>

          <TextInput
            style={modalStyles.input}
            placeholder="Job title (e.g., Looking for a DOP)"
            placeholderTextColor={Colors.textSecondary}
            value={title}
            onChangeText={setTitle}
          />
          <TextInput
            style={[modalStyles.input, { minHeight: 120, textAlignVertical: 'top' }]}
            placeholder="Describe the role, project, timeline..."
            placeholderTextColor={Colors.textSecondary}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={6}
          />

          <TouchableOpacity style={modalStyles.submitBtn} onPress={handleSubmit} disabled={submitting}>
            <Text style={modalStyles.submitText}>{submitting ? 'Posting...' : 'Post Job'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { padding: Spacing.lg, paddingTop: Spacing.sm },
  createBtn: {
    backgroundColor: Colors.primary,
    flex: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
  },
  createBtnText: { color: '#FFF', fontWeight: '600', fontSize: FontSize.sm },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    margin: Spacing.lg,
    marginBottom: 0,
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
  },
  secondaryBtnText: { color: Colors.textSecondary, fontWeight: '500', fontSize: FontSize.sm },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  jobTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
  poster: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  craftBadge: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceLight,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
    marginLeft: Spacing.sm,
  },
  desc: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.md, lineHeight: 20 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.md },
  footerText: { fontSize: FontSize.xs, color: Colors.textSecondary },
  emptyText: { color: Colors.textSecondary, fontSize: FontSize.md },
});

const modalStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.xl, paddingTop: Spacing.xxl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl },
  headerTitle: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  cancel: { color: Colors.primary, fontSize: FontSize.md },
  input: {
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    fontSize: FontSize.md,
    color: Colors.textPrimary,
    marginBottom: Spacing.lg,
  },
  submitBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.sm },
  submitText: { color: '#FFF', fontWeight: '600', fontSize: FontSize.lg },
});
