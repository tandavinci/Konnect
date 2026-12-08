import React, { useState, useEffect, useRef } from 'react';
import { View, Text, FlatList, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../src/lib/api';
import { getSocket } from '../../src/lib/socket';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { MessageBubble } from '../../src/components/MessageBubble';
import { MessageInputBar } from '../../src/components/MessageInputBar';

interface TeamMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  message_text: string;
  message_type: string;
  created_at: string;
}

export default function TeamChatScreen() {
  const { id: teamId } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('Team');
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    loadTeamInfo();
    loadMessages();
    joinTeam();
    const socket = getSocket();
    if (socket) {
      socket.on('team_message', (msg: TeamMessage) => {
        setMessages((prev) => [...prev, msg]);
        scrollToEnd();
      });
      return () => {
        socket.off('team_message');
        socket.emit('leave_team', teamId);
      };
    }
  }, [teamId]);

  async function loadTeamInfo() {
    try {
      const data = await api.getTeamDetails(teamId!);
      setTeamName(data.name);
    } catch {}
  }

  async function loadMessages() {
    try {
      const data = await api.getTeamMessages(teamId!);
      setMessages(data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setTimeout(scrollToEnd, 200);
    }
  }

  function joinTeam() {
    const socket = getSocket();
    if (socket) { socket.emit('join_team', teamId); }
  }

  function scrollToEnd() {
    flatListRef.current?.scrollToEnd({ animated: true });
  }

  async function handleSend() {
    if (!newMessage.trim()) return;
    try {
      await api.sendTeamMessage(teamId!, newMessage.trim());
      setNewMessage('');
      setSendError(null);
    } catch {
      // Text stays in the box so nothing is lost.
      setSendError("Couldn't send. Check your connection and try again.");
    }
  }

  const header = <ScreenHeader title={teamName} />;
  if (loading) return <View style={styles.container}>{header}<SkeletonRows count={4} /></View>;
  if (error && messages.length === 0) {
    return <View style={styles.container}>{header}<ErrorState message={error} onRetry={() => { setLoading(true); loadMessages(); }} /></View>;
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      {header}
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
      <MessageInputBar value={newMessage} onChange={setNewMessage} onSend={handleSend} placeholder="Message the team" error={sendError} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { padding: Spacing.lg, paddingBottom: Spacing.sm },
  systemMsg: { alignItems: 'center', marginVertical: Spacing.sm },
  systemMsgText: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary },
});
