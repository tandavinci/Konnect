import React, { useState, useEffect, useRef } from 'react';
import { View, Text, FlatList, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../src/lib/api';
import { getSocket } from '../../src/lib/socket';
import { useAuth } from '../../src/context/AuthContext';
import { Fonts, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { MessageBubble } from '../../src/components/MessageBubble';
import { MessageInputBar } from '../../src/components/MessageInputBar';

interface Message {
  id: string;
  sender_id: string;
  sender_name: string;
  message_text: string;
  read_at: string | null;
  created_at: string;
}

const SEND_FAILED = "Couldn't send. Check your connection and try again.";

export default function ChatRoomScreen() {
  const styles = useStyles();
  const { id: roomId } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    loadMessages();
    joinRoom();
    const socket = getSocket();
    if (socket) {
      socket.on('new_message', (msg: Message) => {
        setMessages((prev) => [...prev, msg]);
        scrollToEnd();
      });
      socket.on('error', () => setSendError(SEND_FAILED));
      return () => {
        socket.off('new_message');
        socket.off('error');
        socket.emit('leave_room', roomId);
      };
    }
  }, [roomId]);

  async function loadMessages() {
    try {
      const data = await api.getChatMessages(roomId!);
      setMessages(data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setTimeout(scrollToEnd, 200);
    }
  }

  function joinRoom() {
    const socket = getSocket();
    if (socket) {
      socket.emit('join_room', roomId);
      socket.emit('mark_read', { roomId });
    }
  }

  function scrollToEnd() {
    flatListRef.current?.scrollToEnd({ animated: true });
  }

  function handleSend() {
    if (!newMessage.trim()) return;
    const socket = getSocket();
    if (socket && socket.connected) {
      socket.emit('send_message', { roomId, message: newMessage.trim() });
      setNewMessage('');
      setSendError(null);
    } else {
      // Keep the text so nothing is lost.
      setSendError(SEND_FAILED);
    }
  }

  const header = <ScreenHeader title="Messages" />;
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
        renderItem={({ item }) => (
          <MessageBubble text={item.message_text} time={item.created_at} isOwn={item.sender_id === user?.id} />
        )}
        contentContainerStyle={styles.list}
        onContentSizeChange={scrollToEnd}
        ListEmptyComponent={<EmptyState title="No messages yet" help="Say hello and share dates, location and rate." />}
      />
      <MessageInputBar value={newMessage} onChange={setNewMessage} onSend={handleSend} placeholder="Write a message" error={sendError} />
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  list: { padding: 16, paddingBottom: 8 },
}));
