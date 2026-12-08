import { track } from '../../lib/activity';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { api, PostComment } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { timeAgo } from '../../lib/time';
import { Button, Field } from '../form';
import { SkeletonRows } from '../Skeleton';
import { ErrorState, errorText } from '../ErrorState';
import { Fonts, FontSize, Spacing } from '../../constants/theme';
import { makeStyles } from '../../constants/makeStyles';

/** Comments under a post. Anyone can read; only verified members can write. */
export function CommentSection({ postId, authorId, onCount }: { postId: string; authorId: string; onCount: (n: number) => void }) {
  const styles = useStyles();
  const router = useRouter();
  const { user } = useAuth();
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await api.getPostComments(postId);
      setComments(page.data);
      onCount(page.pagination.total);
    } catch (err) {
      setError(errorText(err));
    }
  }, [postId, onCount]);
  useEffect(() => { load(); }, [load]);

  async function submit() {
    if (!draft.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.addPostComment(postId, draft.trim());
      track('comment', 'post', postId);
      setDraft('');
      await load();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.deletePostComment(postId, id);
      await load();
    } catch (err) {
      setActionError(errorText(err));
    }
  }

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!comments) return <SkeletonRows count={2} />;
  return (
    <View style={styles.wrap}>
      {comments.length === 0 ? <Text style={styles.muted}>No comments yet. Verified members can start the thread.</Text> : null}
      {comments.map((c) => (
        <View key={c.id} style={styles.comment}>
          <Text style={styles.who}>{c.author_name}{c.author_verified ? ' (Verified)' : ''} · {timeAgo(c.created_at)}</Text>
          <Text style={styles.body}>{c.body}</Text>
          {user && (user.id === c.author_id || user.id === authorId) ? (
            <TouchableOpacity onPress={() => remove(c.id)}><Text style={styles.muted}>Remove</Text></TouchableOpacity>
          ) : null}
        </View>
      ))}
      {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
      {user?.verified ? (
        <View>
          <Field label="Add a comment" value={draft} onChangeText={setDraft} multiline maxLength={1000} placeholder="Say something useful" />
          <Button title="Comment" onPress={submit} busy={busy} disabled={!draft.trim()} />
        </View>
      ) : (
        <TouchableOpacity onPress={() => router.push('/verify')}>
          <Text style={styles.verify}>Verify to comment. Commenting is for verified members only.</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { marginTop: Spacing.md, paddingLeft: Spacing.md, borderLeftWidth: 1, borderLeftColor: c.borderStrong },
  comment: { marginBottom: Spacing.md },
  who: { fontFamily: Fonts.uiBold, fontSize: FontSize.sm, color: c.text },
  body: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, marginTop: 2, lineHeight: 20 },
  muted: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginBottom: Spacing.sm },
  verify: { fontFamily: Fonts.uiBold, fontSize: FontSize.sm, color: c.link, marginTop: Spacing.sm },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.sm },
}));
