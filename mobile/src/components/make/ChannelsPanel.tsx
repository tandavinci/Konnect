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
import { CARD_TYPES, SetCard } from './SetCard';

export function ChannelsPanel({ teamId, userId, ownerId, tick, crewCount }: { teamId: string; userId: string; ownerId: string; tick: number; crewCount: number }) {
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
      {current ? <Thread key={current.id} teamId={teamId} userId={userId} ownerId={ownerId} crewCount={crewCount} channel={current} onRead={load} /> : null}
    </View>
  );
}

function Thread({ teamId, userId, ownerId, crewCount, channel, onRead }: { teamId: string; userId: string; ownerId: string; crewCount: number; channel: MakeChannel; onRead: () => void }) {
  const styles = useStyles();
  const [messages, setMessages] = useState<TeamMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);
  const canPost = !(channel.kind === 'announcements' || channel.is_readonly) || ownerId === userId;
  const [ackBusy, setAckBusy] = useState('');
  const [ackError, setAckError] = useState<string | null>(null);
  const pinned = (messages || []).filter((m) => m.pinned_at && m.message_type === 'callsheet_card').slice(-1)[0];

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
    const onAck = (e: { team_id: string; message_id: string; user_id: string; ack_count: number }) => {
      if (e.team_id !== teamId) return;
      setMessages((prev) => prev && prev.map((m) => (m.id === e.message_id ? { ...m, ack_count: e.ack_count, acked_by_me: m.acked_by_me || e.user_id === userId } : m)));
    };
    const unsubscribe = subscribeSocket((socket) => {
      if (held) { held.off('team_message', onMessage); held.off('team_ack', onAck); held = null; }
      if (socket) { socket.on('team_message', onMessage); socket.on('team_ack', onAck); held = socket; }
    });
    return () => { unsubscribe(); if (held) { held.off('team_message', onMessage); held.off('team_ack', onAck); } };
  }, [teamId, channel.id]);

  async function ack(messageId: string) {
    setAckBusy(messageId);
    setAckError(null);
    try {
      const r = await api.makeAck(teamId, messageId);
      setMessages((prev) => prev && prev.map((m) => (m.id === messageId ? { ...m, ack_count: r.ack_count, acked_by_me: true } : m)));
    } catch {
      setAckError("Couldn't save that. Try again.");
    } finally {
      setAckBusy('');
    }
  }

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
      {pinned ? (
        <View style={styles.pinned} accessibilityLabel="Pinned call sheet">
          <Text style={styles.pinnedText}>Pinned: {pinned.card?.call_time}  {pinned.card?.place}  ({pinned.ack_count || 0} of {crewCount} confirmed)</Text>
        </View>
      ) : null}
      {ackError ? <Text style={styles.readOnly}>{ackError}</Text> : null}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) =>
          CARD_TYPES.includes(item.message_type) ? (
            <SetCard msg={item} crewCount={crewCount} busy={ackBusy === item.id} onAck={ack} />
          ) : item.message_type === 'system' ? (
            <View style={styles.system}><Text style={styles.systemText}>{item.message_text}</Text></View>
          ) : (
            <MessageBubble text={item.message_text} time={item.created_at} isOwn={item.sender_id === userId} senderName={item.sender_name} />
          )
        }
        ListEmptyComponent={<EmptyState title="Nothing here yet" help={channel.kind === 'announcements' ? 'Only the owner posts here. Call times and schedule changes go in this channel.' : ownerId === userId ? 'Post the call time with /callsheet 06:30 Place, close the day with /wrap, or ask for kit with /gear.' : 'Ask for kit with /gear, or mention someone with @Full Name.'} />}
      />
      {canPost ? (
        <MessageInputBar value={draft} onChange={setDraft} onSend={send} placeholder={ownerId === userId ? `Message #${channel.name}, /callsheet, /wrap, /gear` : `Message #${channel.name}, or /gear`} error={sendError} />
      ) : (
        <Text style={styles.readOnly}>Only the team owner can post in #{channel.name}.</Text>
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
  pinned: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border },
  pinnedText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.text },
  system: { alignItems: 'center', marginVertical: Spacing.sm },
  systemText: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted },
  readOnly: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, padding: Spacing.lg, borderTopWidth: 1, borderTopColor: c.border },
}));
