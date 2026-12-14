import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View, Text, FlatList, RefreshControl, TouchableOpacity, ListViewToken } from 'react-native';
import { useNavigation, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, FeedFilter, FeedItem } from '../../src/lib/api';
import { Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { useAuth, needsInterestPicker } from '../../src/context/AuthContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { Button, Segmented, Toggle } from '../../src/components/form';
import { PostCard } from '../../src/components/feed/PostCard';
import { CrewCallCard, PersonCard, SponsoredCard } from '../../src/components/feed/Cards';
import { flush, setTrackingConsent, track, updateVisiblePosts } from '../../src/lib/activity';

const FILTERS: { value: FeedFilter; label: string }[] = [
  { value: 'for_you', label: 'For you' },
  { value: 'following', label: 'Following' },
  { value: 'rising', label: 'Rising' },
  { value: 'nearby', label: 'Nearby' },
];

const EMPTY: Record<FeedFilter, { title: string; help: string }> = {
  for_you: { title: 'Nothing here yet', help: 'Pick interests so the feed has something to work with, or post your first piece of work.' },
  following: { title: 'No posts from people you follow', help: 'Open a profile and follow people whose work you want to see. Following needs a verified identity.' },
  rising: { title: 'Nothing is getting reactions yet', help: 'Reactions in the last week show up here. React to a post, or share your own.' },
  nearby: { title: 'Nothing near you yet', help: 'Set your home city in Edit profile and share live location to see posts, people and calls close by.' },
};

const NUDGE_EVERY_MS = 3 * 24 * 60 * 60 * 1000;
let lastNudge = 0;

export default function FeedScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const { user } = useAuth();
  const [filter, setFilter] = useState<FeedFilter>('for_you');
  const [items, setItems] = useState<FeedItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [caughtUp, setCaughtUp] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [showNudge, setShowNudge] = useState(false);
  const [demo, setDemo] = useState(false);
  const [boost, setBoost] = useState(false);

  // Discover moves behind a search icon on the Feed header. The tab swap itself lands in a later step.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <TouchableOpacity onPress={() => router.push('/(tabs)/discover')} style={{ marginLeft: 16 }} accessibilityLabel="Find people" accessibilityRole="button">
          <Ionicons name="search-outline" size={22} color={colors.text} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, router, colors.text]);

  useEffect(() => {
    const skipped = !!user?.settings?.interests_skipped_at && !user?.settings?.interests_completed_at;
    if (skipped && !needsInterestPicker(user) && Date.now() - lastNudge > NUDGE_EVERY_MS) setShowNudge(true);
  }, [user]);

  const load = useCallback(async (next: FeedFilter, mode: 'initial' | 'refresh' = 'initial') => {
    if (mode === 'initial') setLoading(true);
    setError(null);
    setMoreError(null);
    try {
      const page = await api.getFeed(next, null, 20, boost);
      setItems(page.items);
      setCursor(page.cursor);
      setCaughtUp(page.caught_up);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [boost]);

  useEffect(() => { load(filter); }, [filter, load]);
  useEffect(() => { api.isDemoMode().then(setDemo); }, []);
  // Tracking stays off unless Settings > Activity turned it on; read live each time the feed opens.
  useEffect(() => {
    api.getSettings().then((s: { tracking_consent: boolean }) => setTrackingConsent(s.tracking_consent)).catch(() => setTrackingConsent(false));
    return () => { updateVisiblePosts([]); void flush(); };
  }, []);
  // A post counts as seen once it is half on screen for 500 ms. Ignored entirely while tracking is off.
  const viewability = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 500 }).current;
  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    updateVisiblePosts(viewableItems.map((v) => v.item as FeedItem).filter((i) => i?.type === 'post').map((i) => i.id));
  }).current;

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.getFeed(filter, cursor, 20, boost);
      setItems((prev) => {
        const have = new Set(prev.map((i) => `${i.type}:${i.id}`));
        return [...prev, ...page.items.filter((i) => !have.has(`${i.type}:${i.id}`))];
      });
      setCursor(page.cursor);
      setCaughtUp(page.caught_up);
    } catch (err) {
      setMoreError(errorText(err));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, filter, loadingMore, boost]);

  async function hide(item: FeedItem) {
    if (item.type === 'ad') return;
    setItems((prev) => prev.filter((i) => !(i.type === item.type && i.id === item.id)));
    track('hide', item.type === 'post' ? 'post' : item.type === 'call' ? 'crew_call' : 'profile', item.id);
    try {
      await api.hideFeedItem(item.type, item.id);
    } catch {
      // The item returns on the next refresh; nothing else to undo.
    }
  }

  const renderItem = ({ item }: { item: FeedItem }) => {
    if (item.type === 'post') {
      return <PostCard reason={item.reason} data={item.data} onHide={() => hide(item)} onDeleted={() => setItems((p) => p.filter((i) => i.id !== item.id))} />;
    }
    if (item.type === 'ad') return <SponsoredCard data={item.data} />;
    if (item.type === 'person') return <PersonCard reason={item.reason} data={item.data} onHide={() => hide(item)} />;
    return <CrewCallCard reason={item.reason} data={item.data} onHide={() => hide(item)} />;
  };

  const header = (
    <View>
      {showNudge ? (
        <View style={styles.nudge}>
          <Text style={styles.nudgeText}>Pick your interests so the feed fits you.</Text>
          <View style={styles.nudgeActions}>
            <TouchableOpacity onPress={() => { lastNudge = Date.now(); setShowNudge(false); router.push('/onboarding'); }}><Text style={styles.nudgeLink}>Pick interests</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => { lastNudge = Date.now(); setShowNudge(false); }}><Text style={styles.nudgeMuted}>Not now</Text></TouchableOpacity>
          </View>
        </View>
      ) : null}
      <View style={styles.bar}>
        <Segmented options={FILTERS} value={filter} onChange={setFilter} />
        <Button title="New post" onPress={() => router.push('/compose-post')} />
        {demo ? <Toggle label="Preview: paid boost (not available in this version)" value={boost} onChange={setBoost} /> : null}
      </View>
    </View>
  );

  const footer = loadingMore ? <SkeletonRows count={2} />
    : moreError ? <ErrorState message={moreError} onRetry={loadMore} />
    : !cursor && caughtUp && items.length > 0 ? (
      <View style={styles.caught}>
        <Text style={styles.caughtTitle}>You&apos;re caught up</Text>
        <Text style={styles.caughtHelp}>That is everything for now. New posts and calls show up on a refresh.</Text>
        <Button title="Refresh" kind="plain" onPress={() => load(filter)} />
      </View>
    ) : null;

  return (
    <View style={styles.container}>
      {header}
      {loading ? (
        <SkeletonRows count={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(filter)} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => `${i.type}:${i.id}`}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(filter, 'refresh'); }} tintColor={colors.primary} />}
          onEndReached={loadMore}
          viewabilityConfig={viewability}
          onViewableItemsChanged={onViewable}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <EmptyState
              title={EMPTY[filter].title}
              help={EMPTY[filter].help}
              actionLabel="New post"
              onAction={() => router.push('/compose-post')}
            />
          }
          ListFooterComponent={footer ?? undefined}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  bar: { padding: Spacing.lg, gap: Spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border },
  nudge: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: c.border },
  nudgeText: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text },
  nudgeActions: { flexDirection: 'row', gap: Spacing.lg, marginTop: Spacing.sm },
  nudgeLink: { fontFamily: Fonts.uiBold, fontSize: FontSize.sm, color: c.link },
  nudgeMuted: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted },
  caught: { padding: Spacing.xl },
  caughtTitle: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: c.text },
  caughtHelp: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, marginVertical: Spacing.sm, lineHeight: 20 },
}));
