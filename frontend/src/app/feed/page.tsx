'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, FeedFilter, FeedItem, Post } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';
import InterestsNudge from '@/components/InterestsNudge';
import { useHotkeys } from '@/components/useHotkeys';
import { useToast } from '@/components/Toast';
import PostCard from '@/components/feed/PostCard';
import { CrewCallCard, PersonCard, SponsoredCard } from '@/components/feed/Cards';
import { observePost, setTrackingConsent, track } from '@/lib/activity';
import ComposePost from '@/components/feed/ComposePost';
import { NEW_POST_EVENT } from '@/lib/events';

const FILTERS: { value: FeedFilter; label: string }[] = [
  { value: 'for_you', label: 'For you' },
  { value: 'following', label: 'Following' },
  { value: 'rising', label: 'Rising' },
  { value: 'nearby', label: 'Nearby' },
];

const EMPTY: Record<FeedFilter, { title: string; help: string }> = {
  for_you: { title: 'Nothing here yet.', help: 'Pick interests so the feed has something to work with, or post your first piece of work.' },
  following: { title: 'You are not following anyone with posts yet.', help: 'Open a profile and follow people whose work you want to see. Following needs a verified identity.' },
  rising: { title: 'Nothing is getting reactions yet.', help: 'Reactions in the last week show up here. React to a post, or share your own.' },
  nearby: { title: 'Nothing near you yet.', help: 'Set your home city in Edit profile and share live location to see posts, people and calls close by.' },
};

export default function FeedPage() {
  return (
    <RequireAuth what="see your feed">
      <Feed />
    </RequireAuth>
  );
}

function Feed() {
  const toast = useToast();
  const [filter, setFilter] = useState<FeedFilter>('for_you');
  const [items, setItems] = useState<FeedItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [caughtUp, setCaughtUp] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [moreError, setMoreError] = useState('');
  const [composing, setComposing] = useState(false);
  const [consent, setConsent] = useState(false);
  const [demo, setDemo] = useState(false);
  const [boost, setBoost] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const observed = useRef(new Map<Element, () => void>());
  const selected = useRef(-1);
  const requestId = useRef(0);

  const load = useCallback(async (next: FeedFilter) => {
    const mine = ++requestId.current;
    setLoading(true);
    setError('');
    setMoreError('');
    try {
      const page = await api.getFeed(next, null, 20, boost);
      if (mine !== requestId.current) return;
      setItems(page.items);
      setCursor(page.cursor);
      setCaughtUp(page.caught_up);
      selected.current = -1;
    } catch (err) {
      if (mine !== requestId.current) return;
      setError(errorText(err, "Couldn't load the feed. Try again."));
    } finally {
      if (mine === requestId.current) setLoading(false);
    }
  }, [boost]);

  useEffect(() => { load(filter); }, [filter, load]);
  useEffect(() => { api.isDemoMode().then(setDemo); }, []);
  // Tracking stays off unless Settings > Activity turned it on. Read live, so a change there applies here.
  useEffect(() => {
    api.getSettings().then((s) => { setTrackingConsent(s.tracking_consent); setConsent(s.tracking_consent); }).catch(() => setTrackingConsent(false));
  }, []);
  // With tracking on, watch each post for impressions and dwell. With it off nothing is observed or queued.
  useEffect(() => {
    if (!consent) return;
    const seen = observed.current;
    document.querySelectorAll<HTMLElement>('[data-feed-item][data-item-type="post"]').forEach((el) => {
      if (!seen.has(el) && el.dataset.itemId) seen.set(el, observePost(el, el.dataset.itemId));
    });
    seen.forEach((stop, el) => { if (!el.isConnected) { stop(); seen.delete(el); } });
  }, [items, consent]);
  useEffect(() => () => { observed.current.forEach((stop) => stop()); observed.current.clear(); }, []);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError('');
    try {
      const page = await api.getFeed(filter, cursor, 20, boost);
      setItems((prev) => {
        const have = new Set(prev.map((i) => `${i.type}:${i.id}`));
        return [...prev, ...page.items.filter((i) => !have.has(`${i.type}:${i.id}`))];
      });
      setCursor(page.cursor);
      setCaughtUp(page.caught_up);
    } catch (err) {
      setMoreError(errorText(err, "Couldn't load more. Try again."));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, filter, loadingMore, boost]);

  // Load the next page when the end of the list scrolls into view.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !cursor || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) loadMore(); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, loadMore, items.length]);

  // Ctrl+K "New post", and ?compose=1 from another page.
  useEffect(() => {
    const open = () => setComposing(true);
    if (new URLSearchParams(window.location.search).get('compose') === '1') open();
    window.addEventListener(NEW_POST_EVENT, open);
    return () => window.removeEventListener(NEW_POST_EVENT, open);
  }, []);

  const hide = useCallback(async (id: string) => {
    const gone = items.find((i) => i.id === id);
    if (!gone) return;
    if (gone.type === 'ad') return;
    setItems((prev) => prev.filter((i) => i.id !== id));
    track('hide', gone.type === 'post' ? 'post' : gone.type === 'call' ? 'crew_call' : 'profile', id);
    try {
      await api.hideFeedItem(gone.type, id);
    } catch (err) {
      toast(errorText(err, "Couldn't hide that. It will come back on refresh."));
    }
  }, [items, toast]);

  function move(delta: 1 | -1) {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-feed-item]'));
    if (nodes.length === 0) return;
    selected.current = Math.min(nodes.length - 1, Math.max(0, selected.current + delta));
    const node = nodes[selected.current];
    nodes.forEach((n) => n.removeAttribute('data-selected'));
    node.setAttribute('data-selected', 'true');
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
  }
  function act(action: 'react' | 'hide') {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-feed-item]'));
    nodes[selected.current]?.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.click();
  }

  // j and k move through items, r reacts, h hides. Plain keys are ignored while typing (useHotkeys).
  useHotkeys((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || composing) return;
    if (e.key === 'j') move(1);
    else if (e.key === 'k') move(-1);
    else if (e.key === 'r') act('react');
    else if (e.key === 'h') act('hide');
  });

  // Your own posts are not ranked into your feed, so the new one is shown at the top of this session.
  function onPosted(post: Post) {
    setComposing(false);
    toast('Posted. It will show up for people who share its tags.');
    setItems((prev) => [{ type: 'post', id: post.id, reason: { code: 'own', text: 'Your post' }, data: post }, ...prev]);
  }

  return (
    <div className="container page" style={{ maxWidth: '760px' }}>
      <header className="page-head">
        <div>
          <h1>Feed</h1>
          <p>Posts, people and crew calls picked from your craft, interests and city.</p>
        </div>
        <button className="btn-primary" type="button" onClick={() => setComposing(true)} disabled={composing}>New post</button>
      </header>
      <InterestsNudge />
      {composing && <ComposePost onPosted={onPosted} onClose={() => setComposing(false)} />}

      <div className="segmented feed-filters" role="group" aria-label="Feed filter">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>{f.label}</button>
        ))}
      </div>

      {demo && (
        <label className="muted" style={{ display: 'flex', gap: '8px', alignItems: 'center', margin: '12px 0', fontSize: '14px' }}>
          <input type="checkbox" checked={boost} onChange={(e) => setBoost(e.target.checked)} />
          <span>Preview: paid boost (not available in this version)</span>
        </label>
      )}

      {loading ? (
        <SkeletonRows count={5} label="Loading feed" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(filter)} />
      ) : items.length === 0 ? (
        <EmptyState
          title={EMPTY[filter].title}
          help={EMPTY[filter].help}
          action={
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button className="btn-primary" type="button" onClick={() => setComposing(true)}>New post</button>
              <Link href="/onboarding"><button className="btn-secondary" type="button">Pick interests</button></Link>
              <Link href="/discover"><button className="btn-secondary" type="button">Find people</button></Link>
            </div>
          }
        />
      ) : (
        <div role="feed" aria-busy={loadingMore}>
          {items.map((item) => {
            if (item.type === 'post') return <PostCard key={`post:${item.id}`} id={item.id} reason={item.reason} data={item.data} onHide={hide} onDeleted={(id) => setItems((p) => p.filter((i) => i.id !== id))} />;
            if (item.type === 'ad') return <SponsoredCard key={`ad:${item.id}`} id={item.id} data={item.data} />;
            if (item.type === 'person') return <PersonCard key={`person:${item.id}`} id={item.id} reason={item.reason} data={item.data} onHide={hide} />;
            return <CrewCallCard key={`call:${item.id}`} id={item.id} reason={item.reason} data={item.data} onHide={hide} />;
          })}
          <div ref={sentinelRef} aria-hidden="true" />
          {loadingMore && <SkeletonRows count={2} label="Loading more" />}
          {moreError && <ErrorState message={moreError} onRetry={loadMore} />}
          {cursor && !loadingMore && !moreError && (
            <div style={{ padding: '16px 0' }}><button className="btn-secondary" type="button" onClick={loadMore}>Show more</button></div>
          )}
          {!cursor && caughtUp && (
            <div style={{ padding: '28px 0' }}>
              <h3>You&apos;re caught up</h3>
              <p className="muted" style={{ margin: '6px 0 14px' }}>That is everything for now. New posts and calls show up on a refresh.</p>
              <button className="btn-secondary" type="button" onClick={() => load(filter)}>Refresh</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
