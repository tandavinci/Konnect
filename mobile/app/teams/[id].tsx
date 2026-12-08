import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, KeyboardAvoidingView, Platform, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api, Team, TeamMember, TeamMessage } from '../../src/lib/api';
import { subscribeSocket } from '../../src/lib/socket';
import { useAuth } from '../../src/context/AuthContext';
import { Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ListRow } from '../../src/components/ListRow';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { MessageBubble } from '../../src/components/MessageBubble';
import { MessageInputBar } from '../../src/components/MessageInputBar';
import { Segmented } from '../../src/components/form';

type TeamDetail = Team & { members: TeamMember[] };

export default function TeamScreen() {
  const styles = useStyles();
  const { id: teamId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [tab, setTab] = useState<'members' | 'chat'>('members');
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);

  const scrollToEnd = () => flatListRef.current?.scrollToEnd({ animated: true });

  const load = useCallback(async () => {
    try {
      const [detail, msgs] = await Promise.all([api.getTeamDetails(teamId!), api.getTeamMessages(teamId!)]);
      setTeam(detail);
      setMessages(msgs || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [teamId]);
  useEffect(() => { load(); }, [load]);

  // Join the team room each time the socket (re)connects.
  useEffect(() => {
    let joined: any = null;
    const onMessage = (msg: TeamMessage) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    const unsubscribe = subscribeSocket((socket) => {
      if (joined) { joined.off('team_message', onMessage); joined = null; }
      if (socket) {
        socket.emit('join_team', teamId);
        socket.on('team_message', onMessage);
        joined = socket;
      }
    });
    return () => {
      unsubscribe();
      if (joined) { joined.off('team_message', onMessage); joined.emit('leave_team', teamId); }
    };
  }, [teamId]);

  async function handleSend() {
    const text = newMessage.trim();
    if (!text) return;
    try {
      const sent: any = await api.sendTeamMessage(teamId!, text);
      // Show it even if the socket echo is late or the socket is down.
      if (sent?.id) setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, { ...sent, sender_name: user?.full_name }]));
      setNewMessage('');
      setSendError(null);
    } catch {
      // Text stays in the box so nothing is lost.
      setSendError("Couldn't send. Check your connection and try again.");
    }
  }

  async function removeMember(m: TeamMember) {
    setMemberError(null);
    try {
      await api.removeTeamMember(teamId!, m.user_id);
      await load();
    } catch (err) {
      setMemberError(errorText(err));
    }
  }

  const header = <ScreenHeader title={team?.name || 'Team'} />;
  if (loading) return <View style={styles.container}>{header}<SkeletonRows count={4} /></View>;
  if (error || !team) {
    return <View style={styles.container}>{header}<ErrorState message={error || undefined} onRetry={() => { setLoading(true); load(); }} /></View>;
  }

  const isOwner = team.owner_id === user?.id;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      {header}
      <View style={styles.tabs}>
        <Segmented options={[{ value: 'members', label: `Crew (${team.members.length})` }, { value: 'chat', label: 'Team chat' }]} value={tab} onChange={setTab} />
      </View>

      {tab === 'members' ? (
        <FlatList
          data={team.members}
          keyExtractor={(m) => m.user_id}
          ListHeaderComponent={
            <View>
              {team.description ? <Text style={styles.description}>{team.description}</Text> : null}
              {memberError ? <Text style={styles.error}>{memberError}</Text> : null}
            </View>
          }
          renderItem={({ item }) => (
            <ListRow onPress={() => router.push(`/user/${item.user_id}`)}>
              <View style={styles.memberTop}>
                <Text style={styles.memberName}>{item.full_name}</Text>
                <Text style={styles.role}>{(item.role || '').toUpperCase()}</Text>
              </View>
              <Text style={styles.memberMeta}>{[item.craft_name, `${item.total_raves ?? 0} Raves`].filter(Boolean).join(' · ')}</Text>
              {isOwner && item.user_id !== team.owner_id && (
                <TouchableOpacity onPress={() => removeMember(item)} accessibilityLabel={`Remove ${item.full_name}`}>
                  <Text style={styles.remove}>Remove from team</Text>
                </TouchableOpacity>
              )}
            </ListRow>
          )}
          ListEmptyComponent={
            <EmptyState title="No one on this team yet" help="Accept applicants on a crew call, then form the team from it." actionLabel="Open crew calls" onAction={() => router.push('/crewcalls')} />
          }
        />
      ) : (
        <>
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) =>
              item.message_type === 'system' ? (
                <View style={styles.systemMsg}><Text style={styles.systemMsgText}>{item.message_text}</Text></View>
              ) : (
                <MessageBubble text={item.message_text} time={item.created_at} isOwn={item.sender_id === user?.id} senderName={item.sender_name} />
              )
            }
            contentContainerStyle={styles.list}
            onContentSizeChange={scrollToEnd}
            ListEmptyComponent={<EmptyState title="No messages yet" help="Post call times and locations here so the whole crew sees them." />}
          />
          <MessageInputBar value={newMessage} onChange={setNewMessage} onSend={handleSend} placeholder="Call time, location, wrap" error={sendError} />
        </>
      )}
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  tabs: { padding: Spacing.lg, paddingBottom: Spacing.sm },
  description: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  memberTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  memberName: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text, flex: 1 },
  role: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.amberText },
  memberMeta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  remove: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.error, marginTop: Spacing.sm },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, paddingHorizontal: Spacing.lg },
  list: { padding: Spacing.lg, paddingBottom: Spacing.sm },
  systemMsg: { alignItems: 'center', marginVertical: Spacing.sm },
  systemMsgText: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted },
}));
