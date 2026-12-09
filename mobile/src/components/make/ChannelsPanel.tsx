import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, FlatList, ScrollView, TouchableOpacity } from 'react-native';
import { api, MakeChannel, TeamMessage } from '../../lib/api';
import { subscribeSocket } from '../../lib/socket';
import { Fonts, Spacing, FontSize, BorderRadius } from '../../constants/theme';
import { makeStyles } from '../../constants/makeStyles';
import { SkeletonRows } from '../Skeleton';
import { EmptyState } from '../EmptyState';
import { ErrorState, errorText } from '../ErrorState';
import { MessageBubble } from '../MessageBubble';
import { MessageInputBar } from '../MessageInputBar';

export function ChannelsPanel({ teamId, userId, ownerId, tick }: { teamId: string; userId: string; ownerId: string; tick: number }) {
  const styles = useStyles();
  const [channels, setChannels] = useState<MakeChannel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api.makeChannels(teamId);
      setChannels(list);
      setCurrentId((id) => id || list[0]?.id || null);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [teamId]);
  useEffect(() => { load(); }, [load, tick]);

  if (error && !channels) return <ErrorState message={error} onRetry={load} />;
  if (!channels) return <SkeletonRows count={3} />;
  const current = channels.find((c) => c.id === currentId) || channels[0];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={{ paddingHorizontal: Spacing.lg, gap: Spacing.sm }}>
        {channels.map((c) => (
          <TouchableOpacity key={c.id} onPress={() => setCurrentId(c.id)} style={[styles.chip, current?.id === c.id && styles.chipOn]} accessibilityLabel={`Channel ${c.name}`}>
            <Text style={[styles.chipText, current?.id === c.id && styles.chipTextOn]}>#{c.name}{c.unread_count > 0 && current?.id !== c.id ? ` ${c.unread_count}` : ''}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {current ? <Thread key={current.id} teamId={teamId} userId={userId} ownerId={ownerId} channel={current} onRead={load} /> : null}
    </View>
  );
}

function Thread({ teamId, userId, ownerId, channel, onRead }: { teamId: string; userId: string; ownerId: string; channel: MakeChannel; onRead: () => void }) {
  const styles = useStyles();
  const [messages, setMessages] = useState<TeamMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);
  const canPost = channel.kind !== 'announcements' || ownerId === userId;

  const load = useCallback(async () => {
    try {
      setMessages(await api.makeMessages(teamId, channel.id));
      setError(null);
      api.makeMarkRead(teamId, channel.id).then(onRead).catch(() => {});
    } catch (err) {
      setError(errorText(err));
    }
  }, [teamId, channel.id, onRead]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let held: any = null;
    const onMessage = (msg: TeamMessage) => {
      if (msg.team_id !== teamId || msg.channel_id !== channel.id) return;
      setMessages((prev) => (prev && !prev.some((m) => m.id === msg.id) ? [...prev, msg] : prev));
    };
    const unsubscribe = subscribeSocket((socket) => {
      if (held) { held.off('team_message', onMessage); held = null; }
      if (socket) { socket.on('team_message', onMessage); held = socket; }
    });
    return () => { unsubscribe(); if (held) held.off('team_message', onMessage); };
  }, [teamId, channel.id]);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    try {
      const sent = await api.makeSend(teamId, channel.id, text);
      setMessages((prev) => (prev && !prev.some((m) => m.id === sent.id) ? [...prev, sent] : prev));
      setDraft('');
      setSendError(null);
    } catch {
      setSendError("Couldn't send. Check your connection and try again.");
    }
  }

  if (error && !messages) return <ErrorState message={error} onRetry={load} />;
  if (!messages) return <SkeletonRows count={4} />;
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) =>
          item.message_type === 'system' ? (
            <View style={styles.system}><Text style={styles.systemText}>{item.message_text}</Text></View>
          ) : (
            <MessageBubble text={item.message_text} time={item.created_at} isOwn={item.sender_id === userId} senderName={item.sender_name} />
          )
        }
        ListEmptyComponent={<EmptyState title="Nothing here yet" help={channel.kind === 'announcements' ? 'Only the owner posts here. Call times and schedule changes go in this channel.' : 'Post call times, locations and who brings what. Mention someone with @Full Name.'} />}
      />
      {canPost ? (
        <MessageInputBar value={draft} onChange={setDraft} onSend={send} placeholder={`Message #${channel.name}`} error={sendError} />
      ) : (
        <Text style={styles.readOnly}>Only the team owner can post in #announcements.</Text>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  chips: { flexGrow: 0, paddingVertical: Spacing.sm },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderWidth: 1, borderColor: c.borderStrong, borderRadius: BorderRadius.full },
  chipOn: { backgroundColor: c.text, borderColor: c.text },
  chipText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.text },
  chipTextOn: { color: c.bg },
  list: { padding: Spacing.lg, paddingBottom: Spacing.sm },
  system: { alignItems: 'center', marginVertical: Spacing.sm },
  systemText: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted },
  readOnly: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, padding: Spacing.lg, borderTopWidth: 1, borderTopColor: c.border },
}));
