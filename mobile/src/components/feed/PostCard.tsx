import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Image, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { api, FeedReason, Post } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { timeAgo } from '../../lib/time';
import { track } from '../../lib/activity';
import { Field, Button } from '../form';
import { errorText } from '../ErrorState';
import { CommentSection } from './CommentSection';
import { useStyles as useCardStyles } from './Cards';
import { Fonts, FontSize, Spacing } from '../../constants/theme';
import { makeStyles } from '../../constants/makeStyles';

export function PostCard({ reason, data, onHide, onDeleted }: { reason: FeedReason; data: Post; onHide: () => void; onDeleted: () => void }) {
  const card = useCardStyles();
  const styles = useStyles();
  const router = useRouter();
  const { user } = useAuth();
  const [reacted, setReacted] = useState(data.reacted);
  const [reactions, setReactions] = useState(data.reaction_count);
  const [commentCount, setCommentCount] = useState(data.comment_count);
  const [showComments, setShowComments] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason2, setReason2] = useState('');
  const [reported, setReported] = useState(false);
  const own = user?.id === data.author_id;

  async function toggleReact() {
    const was = reacted;
    setReacted(!was);
    setReactions((n) => n + (was ? -1 : 1));
    setError(null);
    try {
      const next = was ? await api.unreactToPost(data.id) : await api.reactToPost(data.id);
      setReacted(next.reacted);
      setReactions(next.reaction_count);
      if (!was) track('react', 'post', data.id);
    } catch (err) {
      setReacted(was);
      setReactions((n) => n + (was ? 1 : -1));
      setError(errorText(err));
    }
  }

  async function sendReport() {
    try {
      await api.reportPost(data.id, reason2.trim());
      track('report', 'post', data.id);
      setReporting(false);
      setReported(true);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function remove() {
    try {
      await api.deletePost(data.id);
      onDeleted();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={card.item}>
      <Text style={card.reason}>{reason.text}</Text>
      <TouchableOpacity onPress={() => router.push(`/user/${data.author_id}`)} accessibilityRole="link">
        <Text style={styles.author}>{data.author_name}{data.author_verified ? '  (Verified)' : ''}</Text>
      </TouchableOpacity>
      <Text style={card.meta}>{[data.author_craft, timeAgo(data.created_at)].filter(Boolean).join(' · ')}</Text>
      <Text style={styles.body}>{data.body}</Text>
      {data.media.length > 0 ? (
        <View style={styles.media}>
          {data.media.map((m) => (
            <Image key={m.id} source={{ uri: m.url }} style={data.media.length === 1 ? styles.mediaOne : styles.mediaMany} accessibilityLabel={`Photo ${m.position} from ${data.author_name}`} />
          ))}
        </View>
      ) : null}
      {data.link_url ? (
        <TouchableOpacity onPress={() => Linking.openURL(data.link_url!)} accessibilityRole="link">
          <Text style={card.link}>{new URL(data.link_url).hostname.replace(/^www\./, '')}</Text>
        </TouchableOpacity>
      ) : null}
      {data.interests.length > 0 ? <Text style={card.meta}>{data.interests.map((t) => t.label).join(' · ')}</Text> : null}
      <View style={card.actions}>
        <TouchableOpacity onPress={toggleReact} accessibilityRole="button" accessibilityState={{ selected: reacted }}>
          <Text style={reacted ? styles.on : card.link}>{reacted ? 'Reacted' : 'React'} · {reactions}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setShowComments((s) => !s)} accessibilityRole="button">
          <Text style={card.link}>Comments · {commentCount}</Text>
        </TouchableOpacity>
        {!own ? <TouchableOpacity onPress={onHide}><Text style={card.muted}>Not interested</Text></TouchableOpacity> : null}
        {!own && !reported ? <TouchableOpacity onPress={() => setReporting((r) => !r)}><Text style={card.muted}>Report</Text></TouchableOpacity> : null}
        {own ? <TouchableOpacity onPress={remove}><Text style={card.muted}>Delete</Text></TouchableOpacity> : null}
        {reported ? <Text style={card.muted}>Report sent. Thanks.</Text> : null}
      </View>
      {reporting ? (
        <View>
          <Field label="What is wrong with this post?" value={reason2} onChangeText={setReason2} maxLength={500} />
          <Button title="Send report" onPress={sendReport} disabled={reason2.trim().length < 3} />
          <Button title="Cancel" kind="plain" onPress={() => setReporting(false)} />
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {showComments ? <CommentSection postId={data.id} authorId={data.author_id} onCount={setCommentCount} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  author: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: c.text },
  body: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, lineHeight: 22, marginTop: Spacing.sm },
  media: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: Spacing.sm },
  mediaOne: { width: '100%', height: 220, backgroundColor: c.surface2 },
  mediaMany: { width: '49%', height: 130, backgroundColor: c.surface2 },
  on: { fontFamily: Fonts.uiBold, fontSize: FontSize.sm, color: c.amberText },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginTop: Spacing.sm },
}));
