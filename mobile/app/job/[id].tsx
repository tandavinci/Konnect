import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { PitchForm } from '../../src/components/PitchForm';
import { PitchRow, Comment } from '../../src/components/PitchRow';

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

export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [messageError, setMessageError] = useState<string | null>(null);

  useEffect(() => {
    loadJob();
    loadComments();
  }, [id]);

  async function loadJob() {
    try {
      const data = await api.getJob(id!);
      setJob(data);
      setError(null);
    } catch (err) {
      setError(errorText(err));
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

  // Optimistic: show the pitch right away, drop it again if the request fails.
  async function sendPitch(text: string): Promise<string | null> {
    const tempId = `pending-${Date.now()}`;
    const pending: Comment = {
      id: tempId,
      comment_text: text,
      commenter_id: user?.id || '',
      commenter_name: user?.full_name || 'You',
      commenter_raves: user?.total_raves || 0,
      commenter_craft: user?.primary_craft || '',
      commenter_city: user?.home_city || '',
      created_at: new Date().toISOString(),
      pending: true,
    };
    setComments((prev) => [pending, ...prev]);
    try {
      await api.addComment(id!, text);
      await loadComments();
      return null;
    } catch (err: any) {
      setComments((prev) => prev.filter((c) => c.id !== tempId));
      return errorText(err);
    }
  }

  async function handleMessage(commenterId: string) {
    setMessageError(null);
    try {
      const room = await api.createChatRoom(commenterId, id!);
      router.push(`/chatroom/${room.id}`);
    } catch (err: any) {
      setMessageError(errorText(err));
    }
  }

  if (loading) return <View style={styles.container}><ScreenHeader title="Job" /><SkeletonRows count={3} /></View>;
  if (!job) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Job" />
        <ErrorState message={error || 'This job was closed or removed.'} onRetry={() => { setLoading(true); loadJob(); }} />
      </View>
    );
  }

  const isPoster = user?.id === job.poster_id;
  const canComment = job.status === 'OPEN' && !isPoster;
  const details = [job.location, job.budget_range].filter(Boolean).join(' · ');

  return (
    <ScrollView style={styles.container}>
      <ScreenHeader title={job.title} />
      <View style={styles.section}>
        <Text style={styles.craft}>
          {(job.target_craft || '').toUpperCase()}
          <Text style={job.status === 'OPEN' ? styles.open : styles.closed}>{`  ${job.status}`}</Text>
        </Text>
        <Text style={styles.title}>{job.title}</Text>
        <Text style={styles.poster}>{job.poster_name} · {job.poster_raves} Raves</Text>
        {details ? <Text style={styles.details}>{details}</Text> : null}
        <Text style={styles.description}>{job.description}</Text>
        <Text style={styles.date}>Posted {new Date(job.created_at).toLocaleDateString()}</Text>
      </View>

      {canComment && <PitchForm onSubmit={sendPitch} />}

      <View style={styles.pitchesHeader}>
        <Text style={styles.sectionTitle}>PITCHES ({comments.length})</Text>
        {messageError ? <Text style={styles.error}>{messageError}</Text> : null}
      </View>
      {comments.map((comment) => (
        <PitchRow key={comment.id} comment={comment} canMessage={isPoster} onMessage={() => handleMessage(comment.commenter_id)} />
      ))}
      {comments.length === 0 && <EmptyState title="No pitches yet" help={canComment ? 'Send the first one above.' : 'Pitches from crew show up here.'} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  section: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  craft: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.primary, marginBottom: 2 },
  open: { color: Colors.success },
  closed: { color: Colors.error },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: Colors.textPrimary },
  poster: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.xs },
  details: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: Colors.textPrimary, marginTop: Spacing.sm },
  description: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 22, marginTop: Spacing.lg },
  date: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.md },
  pitchesHeader: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.textSecondary },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, marginTop: Spacing.sm },
});
