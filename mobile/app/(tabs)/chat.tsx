import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { getSocket } from '../../src/lib/socket';
import { Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ListRow } from '../../src/components/ListRow';

interface ChatRoom {
  room_id: string;
  job_id: string;
  job_title: string;
  other_user_id: string;
  other_user_name: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export default function ChatScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadRooms();
    const socket = getSocket();
    if (socket) {
      socket.on('message_notification', () => {
        loadRooms();
      });
      return () => { socket.off('message_notification'); };
    }
  }, []);

  const loadRooms = async () => {
    try {
      const data = await api.getChatRooms();
      setRooms(data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadRooms();
  }, []);

  const retry = () => {
    setLoading(true);
    loadRooms();
  };

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff < 86400000) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString();
  };

  const renderItem = ({ item }: { item: ChatRoom }) => (
    <ListRow style={styles.row} onPress={() => router.push(`/chatroom/${item.room_id}`)}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.name} numberOfLines={1}>{item.other_user_name}</Text>
          {item.last_message_at && <Text style={styles.time}>{formatTime(item.last_message_at)}</Text>}
        </View>
        {item.job_title && <Text style={styles.jobRef} numberOfLines={1}>Re: {item.job_title}</Text>}
        {item.last_message && <Text style={styles.lastMessage} numberOfLines={1}>{item.last_message}</Text>}
      </View>
      {item.unread_count > 0 && (
        <View style={styles.unreadBadge}>
          <Text style={styles.unreadText}>{item.unread_count > 9 ? '9+' : item.unread_count}</Text>
        </View>
      )}
    </ListRow>
  );

  if (loading) return <SkeletonRows />;
  if (error && rooms.length === 0) return <View style={styles.container}><ErrorState message={error} onRetry={retry} /></View>;

  return (
    <View style={styles.container}>
      <FlatList
        data={rooms}
        keyExtractor={(item) => item.room_id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListEmptyComponent={<EmptyState title="No conversations yet" help="Messages start from a job pitch or a team." />}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  row: { flexDirection: 'row', alignItems: 'center' },
  content: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text, flex: 1, marginRight: Spacing.sm },
  time: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted },
  jobRef: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted, marginTop: 2 },
  lastMessage: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: Spacing.xs },
  unreadBadge: { backgroundColor: c.primary, borderRadius: 10, minWidth: 20, height: 20, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5, marginLeft: Spacing.sm },
  unreadText: { color: c.onPrimary, fontSize: 11, fontFamily: Fonts.uiBold },
}));
