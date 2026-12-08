import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ListRow } from '../../src/components/ListRow';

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
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    loadFeed(1, true);
  }, []);

  const retry = () => {
    setLoading(true);
    loadFeed(1, true);
  };

  const onEndReached = () => {
    if (hasMore && !loading) {
      loadFeed(page + 1);
    }
  };

  const renderItem = ({ item }: { item: FeedItem }) => (
    <ListRow onPress={() => router.push(`/user/${item.id}`)}>
      <View style={styles.topLine}>
        <Text style={styles.name}>{item.full_name}</Text>
        <Text style={styles.raves}>{item.total_raves} Raves</Text>
      </View>
      <Text style={styles.meta}>
        {[item.craft_name, item.home_city].filter(Boolean).join(' · ')}
      </Text>
      {item.bio && <Text style={styles.bio} numberOfLines={2}>{item.bio}</Text>}
    </ListRow>
  );

  if (loading && feed.length === 0) return <SkeletonRows />;
  if (error && feed.length === 0) return <View style={styles.container}><ErrorState message={error} onRetry={retry} /></View>;

  return (
    <View style={styles.container}>
      <FlatList
        data={feed}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={<EmptyState title="No raves yet" help="Be the first to rave someone's work." />}
        ListFooterComponent={hasMore && feed.length > 0 ? <ActivityIndicator style={{ padding: 16 }} color={colors.primary} /> : null}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: c.text, flex: 1 },
  raves: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.amberText, marginLeft: Spacing.sm },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  bio: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, marginTop: Spacing.sm, lineHeight: 20 },
}));
