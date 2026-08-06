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
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

interface FeedItem {
  id: string;
  full_name: string;
  total_raves: number;
  craft_name: string;
  department: string;
  bio: string | null;
  home_city: string | null;
  velocity_score: number;
}

export default function FeedScreen() {
  const router = useRouter();
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  useEffect(() => {
    loadFeed(1, true);
  }, []);

  const loadFeed = async (p: number, reset = false) => {
    try {
      const result = await api.getRaveFeed(p);
      const items = result.data || [];
      setFeed(reset ? items : [...feed, ...items]);
      setHasMore(items.length >= 20);
      setPage(p);
    } catch (err) {
      console.error('Feed load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadFeed(1, true);
  }, []);

  const onEndReached = () => {
    if (hasMore && !loading) {
      loadFeed(page + 1);
    }
  };

  const renderItem = ({ item }: { item: FeedItem }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push(`/user/${item.id}`)}
      activeOpacity={0.7}
    >
      <View style={styles.avatar} />
      <View style={styles.cardContent}>
        <Text style={styles.name}>{item.full_name}</Text>
        <View style={styles.badges}>
          {item.craft_name && <Text style={styles.badge}>{item.craft_name}</Text>}
          <Text style={[styles.badge, styles.raveBadge]}>{item.total_raves} Raves</Text>
          {item.home_city && <Text style={styles.badge}>{item.home_city}</Text>}
        </View>
        {item.bio && (
          <Text style={styles.bio} numberOfLines={2}>{item.bio}</Text>
        )}
      </View>
    </TouchableOpacity>
  );

  if (loading && feed.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={feed}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <View style={styles.center}>
            <Text style={styles.emptyText}>No filmmakers in the feed yet.</Text>
          </View>
        }
        ListFooterComponent={
          hasMore && feed.length > 0 ? (
            <ActivityIndicator style={{ padding: 16 }} color={Colors.primary} />
          ) : null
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
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: Colors.surfaceLight,
    marginRight: Spacing.md,
  },
  cardContent: { flex: 1 },
  name: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.xs },
  badge: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceLight,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  raveBadge: {
    backgroundColor: 'rgba(108, 99, 255, 0.15)',
    color: Colors.primary,
  },
  bio: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.sm },
  emptyText: { color: Colors.textSecondary, fontSize: FontSize.md },
});
