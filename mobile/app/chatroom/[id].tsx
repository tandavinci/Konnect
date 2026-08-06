import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { api } from '../../src/lib/api';
import { getSocket } from '../../src/lib/socket';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

interface Message {
  id: string;
  sender_id: string;
  sender_name: string;
  message_text: string;
  read_at: string | null;
  created_at: string;
}

export default function ChatRoomScreen() {
  const { id: roomId } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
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

      return () => {
        socket.off('new_message');
        socket.emit('leave_room', roomId);
      };
    }
  }, [roomId]);

  async function loadMessages() {
    try {
      const data = await api.getChatMessages(roomId!);
      setMessages(data || []);
    } catch (err) {
      console.error('Messages load error:', err);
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
    if (socket) {
      socket.emit('send_message', { roomId, message: newMessage.trim() });
      setNewMessage('');
    }
  }

  const renderMessage = ({ item }: { item: Message }) => {
    const isOwn = item.sender_id === user?.id;
    return (
      <View style={[styles.msgRow, isOwn ? styles.msgRowOwn : styles.msgRowOther]}>
        <View style={[styles.msgBubble, isOwn ? styles.msgBubbleOwn : styles.msgBubbleOther]}>
          <Text style={[styles.msgText, isOwn && styles.msgTextOwn]}>{item.message_text}</Text>
          <Text style={[styles.msgTime, isOwn && styles.msgTimeOwn]}>
            {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Chat', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <Stack.Screen options={{ title: 'Chat', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />

      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={renderMessage}
        contentContainerStyle={styles.messagesList}
        onContentSizeChange={scrollToEnd}
        ListEmptyComponent={
          <View style={styles.emptyChat}>
            <Text style={styles.emptyChatText}>No messages yet. Say hello!</Text>
          </View>
        }
      />

      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={newMessage}
          onChangeText={setNewMessage}
          placeholder="Type a message..."
          placeholderTextColor={Colors.textSecondary}
          multiline
          maxLength={1000}
        />
        <TouchableOpacity
          style={[styles.sendBtn, !newMessage.trim() && styles.sendBtnDisabled]}
          onPress={handleSend}
          disabled={!newMessage.trim()}
        >
          <Text style={styles.sendBtnText}>Send</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  messagesList: { padding: Spacing.lg, paddingBottom: Spacing.sm },
  msgRow: { marginBottom: Spacing.sm },
  msgRowOwn: { alignItems: 'flex-end' },
  msgRowOther: { alignItems: 'flex-start' },
  msgBubble: {
    maxWidth: '75%',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
  },
  msgBubbleOwn: { backgroundColor: Colors.primary, borderBottomRightRadius: 4 },
  msgBubbleOther: { backgroundColor: Colors.surfaceLight, borderBottomLeftRadius: 4 },
  msgText: { fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 20 },
  msgTextOwn: { color: '#FFF' },
  msgTime: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.xs, alignSelf: 'flex-end' },
  msgTimeOwn: { color: 'rgba(255,255,255,0.7)' },
  emptyChat: { alignItems: 'center', marginTop: 60 },
  emptyChatText: { color: Colors.textSecondary },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  input: {
    flex: 1,
    backgroundColor: Colors.surfaceLight,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    maxHeight: 100,
    marginRight: Spacing.sm,
  },
  sendBtn: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.5 },
  sendBtnText: { color: '#FFF', fontWeight: '600', fontSize: FontSize.md },
});
