import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Stack } from 'expo-router';
import { api } from '../src/lib/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../src/constants/theme';

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: any;
  read_at: string | null;
  created_at: string;
}

export default function NotificationsScreen() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadNotifications();
  }, []);

  async function loadNotifications() {
    try {
      const result = await api.getNotifications();
      setNotifications(result.data || []);
    } catch (err) {
      console.error('Notifications load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadNotifications();
  }, []);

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

  const getIcon = (type: string) => {
    switch (type) {
      case 'rave_received': return '🎉';
      case 'comment_on_job': return '💬';
      case 'message_received': return '✉️';
      default: return '🔔';
    }
  };

  const renderItem = ({ item }: { item: Notification }) => (
    <TouchableOpacity
      style={[styles.card, !item.read_at && styles.cardUnread]}
      onPress={() => markRead(item.id)}
      activeOpacity={0.7}
    >
      <Text style={styles.icon}>{getIcon(item.type)}</Text>
      <View style={styles.cardContent}>
        <Text style={[styles.title, !item.read_at && styles.titleUnread]}>{item.title}</Text>
        {item.body && <Text style={styles.body} numberOfLines={2}>{item.body}</Text>}
        <Text style={styles.time}>
          {new Date(item.created_at).toLocaleString()}
        </Text>
      </View>
      {!item.read_at && <View style={styles.unreadDot} />}
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Notifications', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const hasUnread = notifications.some((n) => !n.read_at);

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: 'Notifications',
          headerStyle: { backgroundColor: Colors.surface },
          headerTintColor: Colors.textPrimary,
          headerRight: hasUnread
            ? () => (
                <TouchableOpacity onPress={markAllRead} style={{ marginRight: Spacing.lg }}>
                  <Text style={{ color: Colors.primary, fontSize: FontSize.sm }}>Mark all read</Text>
                </TouchableOpacity>
              )
            : undefined,
        }}
      />

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No notifications yet</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  list: { padding: Spacing.lg },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardUnread: {
    backgroundColor: 'rgba(108, 99, 255, 0.05)',
    borderColor: 'rgba(108, 99, 255, 0.2)',
  },
  icon: { fontSize: 24, marginRight: Spacing.md },
  cardContent: { flex: 1 },
  title: { fontSize: FontSize.md, color: Colors.textPrimary },
  titleUnread: { fontWeight: '600' },
  body: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  time: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.xs },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.primary,
    marginLeft: Spacing.sm,
  },
  emptyContainer: { alignItems: 'center', marginTop: 60 },
  emptyText: { color: Colors.textSecondary, fontSize: FontSize.md },
});
