import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../src/lib/api';
import { Fonts, Spacing, FontSize } from '../src/constants/theme';
import { makeStyles } from '../src/constants/makeStyles';
import { useTheme } from '../src/context/ThemeContext';
import { SkeletonRows } from '../src/components/Skeleton';
import { EmptyState } from '../src/components/EmptyState';
import { ErrorState, errorText } from '../src/components/ErrorState';
import { ListRow } from '../src/components/ListRow';
import { ScreenHeader } from '../src/components/ScreenHeader';

export type NotificationType =
  | 'rave_received'
  | 'comment_on_job'
  | 'message_received'
  | 'CREW_CALL_INVITE'
  | 'CREW_CALL_APPLICATION'
  | 'CREW_CALL_ACCEPTED'
  | 'CREW_CALL_REJECTED'
  | 'TEAM_FORMED'
  | 'TEAM_MEMBER_ADDED'
  | 'NEW_FOLLOWER'
  | 'POST_COMMENT_RECEIVED';

interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  data: any;
  read_at: string | null;
  created_at: string;
}

function iconFor(type: NotificationType): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case 'rave_received': return 'heart-outline';
    case 'comment_on_job': return 'chatbubble-outline';
    case 'message_received': return 'mail-outline';
    case 'CREW_CALL_INVITE': return 'megaphone-outline';
    case 'CREW_CALL_APPLICATION': return 'person-add-outline';
    case 'CREW_CALL_ACCEPTED': return 'checkmark-circle-outline';
    case 'CREW_CALL_REJECTED': return 'close-circle-outline';
    case 'TEAM_FORMED':
    case 'TEAM_MEMBER_ADDED':
    case 'NEW_FOLLOWER': return 'people-outline';
    case 'POST_COMMENT_RECEIVED': return 'chatbubble-outline';
    default: return 'notifications-outline';
  }
}

export default function NotificationsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadNotifications();
  }, []);

  async function loadNotifications() {
    try {
      const result = await api.getNotifications();
      setNotifications(result.data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadNotifications();
  }, []);

  function retry() {
    setLoading(true);
    loadNotifications();
  }

  async function markAllRead() {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read_at: new Date().toISOString() })));
    } catch {}
  }

  async function markRead(id: string) {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, read_at: new Date().toISOString() } : n));
    } catch {}
  }

  const hasUnread = notifications.some((n) => !n.read_at);

  const header = (
    <ScreenHeader
      title="Notifications"
      headerRight={hasUnread ? () => (
        <TouchableOpacity onPress={markAllRead} style={{ marginRight: Spacing.lg }}>
          <Text style={{ color: colors.link, fontFamily: Fonts.uiMedium, fontSize: FontSize.sm }}>Mark all read</Text>
        </TouchableOpacity>
      ) : undefined}
    />
  );

  if (loading) return <View style={styles.container}>{header}<SkeletonRows /></View>;
  if (error && notifications.length === 0) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={retry} /></View>;

  const renderItem = ({ item }: { item: Notification }) => (
    <ListRow style={styles.row} onPress={() => markRead(item.id)}>
      <Ionicons name={iconFor(item.type)} size={22} color={item.read_at ? colors.textMuted : colors.primary} style={styles.icon} />
      <View style={styles.content}>
        <Text style={[styles.title, !item.read_at && styles.titleUnread]}>{item.title}</Text>
        {item.body && <Text style={styles.body} numberOfLines={2}>{item.body}</Text>}
        <Text style={styles.time}>{new Date(item.created_at).toLocaleString()}</Text>
      </View>
      {!item.read_at && <View style={styles.unreadDot} />}
    </ListRow>
  );

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListEmptyComponent={<EmptyState title="Nothing new" help="Raves, pitches and crew calls show up here." />}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { marginRight: Spacing.md },
  content: { flex: 1 },
  title: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text },
  titleUnread: { fontFamily: Fonts.uiBold },
  body: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  time: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted, marginTop: Spacing.xs },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.primary, marginLeft: Spacing.sm },
}));
