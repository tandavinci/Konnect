import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  FlatList,
} from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

interface JobDetail {
  id: string;
  title: string;
  description: string;
  status: string;
  poster_id: string;
  poster_name: string;
  poster_raves: number;
  target_craft: string;
  department: string;
  location: string | null;
  budget_range: string | null;
  created_at: string;
}

interface Comment {
  id: string;
  comment_text: string;
  commenter_id: string;
  commenter_name: string;
  commenter_raves: number;
  commenter_craft: string;
  commenter_city: string;
  created_at: string;
}

export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadJob();
    loadComments();
  }, [id]);

  async function loadJob() {
    try {
      const data = await api.getJob(id!);
      setJob(data);
    } catch (err) {
      console.error('Job load error:', err);
    } finally {
      setLoading(false);
    }
  }

  async function loadComments() {
    try {
      const result = await api.getComments(id!);
      setComments(result.data || []);
    } catch {}
  }

  async function handleSubmitComment() {
    if (!newComment.trim() || newComment.trim().length < 10) {
      Alert.alert('Error', 'Pitch must be at least 10 characters');
      return;
    }
    setSubmitting(true);
    try {
      await api.addComment(id!, newComment.trim());
      setNewComment('');
      loadComments();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to submit pitch');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMessage(commenterId: string) {
    try {
      const room = await api.createChatRoom(commenterId, id!);
      router.push(`/chatroom/${room.id}`);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Cannot start conversation');
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Job', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!job) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Job' }} />
        <Text style={{ color: Colors.textSecondary }}>Job not found.</Text>
      </View>
    );
  }

  const isPoster = user?.id === job.poster_id;
  const canComment = job.status === 'OPEN' && !isPoster;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: job.title, headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />

      {/* Job Detail Card */}
      <View style={styles.card}>
        <View style={styles.jobHeader}>
          <Text style={styles.jobTitle}>{job.title}</Text>
          <Text style={[styles.statusBadge, job.status === 'OPEN' ? styles.statusOpen : styles.statusClosed]}>
            {job.status}
          </Text>
        </View>
        <Text style={styles.poster}>Posted by {job.poster_name} ({job.poster_raves} Raves)</Text>
        <View style={styles.metaBadges}>
          {job.target_craft && <Text style={styles.badge}>{job.target_craft}</Text>}
          {job.location && <Text style={styles.badge}>{job.location}</Text>}
          {job.budget_range && <Text style={styles.badge}>{job.budget_range}</Text>}
        </View>
        <Text style={styles.description}>{job.description}</Text>
        <Text style={styles.date}>Posted {new Date(job.created_at).toLocaleDateString()}</Text>
      </View>

      {/* Comment Input */}
      {canComment && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Submit Your Pitch</Text>
          <TextInput
            style={styles.commentInput}
            placeholder="Write your pitch..."
            placeholderTextColor={Colors.textSecondary}
            value={newComment}
            onChangeText={setNewComment}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />
          <TouchableOpacity style={styles.submitBtn} onPress={handleSubmitComment} disabled={submitting}>
            <Text style={styles.submitText}>{submitting ? 'Submitting...' : 'Submit Pitch'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Comments */}
      <Text style={styles.sectionTitle}>Pitches ({comments.length})</Text>
      {comments.map((comment) => (
        <View key={comment.id} style={styles.card}>
          <View style={styles.commentHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.commenterName}>{comment.commenter_name}</Text>
              <View style={styles.metaBadges}>
                {comment.commenter_craft && <Text style={styles.badge}>{comment.commenter_craft}</Text>}
                <Text style={[styles.badge, styles.raveBadge]}>{comment.commenter_raves} Raves</Text>
                {comment.commenter_city && <Text style={styles.badge}>{comment.commenter_city}</Text>}
              </View>
            </View>
            {isPoster && (
              <TouchableOpacity style={styles.messageBtn} onPress={() => handleMessage(comment.commenter_id)}>
                <Text style={styles.messageBtnText}>Message</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.commentText}>{comment.comment_text}</Text>
          <Text style={styles.commentDate}>{new Date(comment.created_at).toLocaleString()}</Text>
        </View>
      ))}

      {comments.length === 0 && (
        <Text style={styles.emptyText}>No pitches yet. Be the first to apply!</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  jobHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  jobTitle: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.textPrimary, flex: 1, marginRight: Spacing.sm },
  statusBadge: { fontSize: FontSize.xs, paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.full, overflow: 'hidden' },
  statusOpen: { backgroundColor: 'rgba(76,175,80,0.15)', color: Colors.success },
  statusClosed: { backgroundColor: 'rgba(244,67,54,0.15)', color: Colors.error },
  poster: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.xs },
  metaBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm },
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
  description: { fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 22, marginTop: Spacing.lg },
  date: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.md },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary, marginBottom: Spacing.md },
  commentInput: {
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    minHeight: 100,
    marginBottom: Spacing.md,
  },
  submitBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center' },
  submitText: { color: '#FFF', fontWeight: '600' },
  commentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  commenterName: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textPrimary },
  messageBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs },
  messageBtnText: { color: '#FFF', fontSize: FontSize.xs, fontWeight: '600' },
  commentText: { fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 20, marginTop: Spacing.md },
  commentDate: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.sm },
  emptyText: { color: Colors.textSecondary, fontSize: FontSize.md, textAlign: 'center', marginTop: Spacing.lg },
});
