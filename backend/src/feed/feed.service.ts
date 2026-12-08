import { randomUUID } from 'crypto';
import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { postsService, PostView } from '../services/posts.service';
import { eventsService } from '../services/events.service';
import { generateCandidates, loadViewer } from './candidates';
import { AdCard, countAdServed, hydrateAds, loadAdCandidates, pickAds, slotAds } from './ads';
import { rankFeed, itemKey } from './ranker';
import {
  Cursor, decodeCursor, encodeCursor, loadServed, loadSnapshot, markServed, saveSnapshot, SnapshotItem,
} from './snapshot';
import { FeedMode, ItemType, Reason } from './types';
import { SNAPSHOT_SIZE } from './weights';

export const FEED_MODES: FeedMode[] = ['for_you', 'following', 'rising', 'nearby'];

export interface PersonCard {
  id: string;
  full_name: string;
  headshot_url: string | null;
  craft_name: string | null;
  home_city: string | null;
  home_state: string | null;
  total_raves: number;
  verified: boolean;
}
export interface CallCard {
  id: string;
  title: string;
  poster_id: string;
  poster_name: string;
  target_craft: string | null;
  start_date: string;
  end_date: string;
  location_city: string | null;
  location_state: string | null;
  day_rate: string | null;
  urgency: 'urgent' | 'normal' | 'planned';
  application_count: number;
}
export interface FeedItem {
  type: ItemType | 'ad';
  id: string;
  reason: Reason;
  data: PostView | PersonCard | CallCard | AdCard;
}
export interface FeedPage {
  items: FeedItem[];
  cursor: string | null;
  filter: FeedMode;
  caught_up: boolean;
}

async function hydratePeople(ids: string[]): Promise<Map<string, PersonCard>> {
  if (ids.length === 0) return new Map();
  const r = await query(
    `SELECT u.id, u.full_name, up.headshot_url, ct.craft_name, ul.home_city, ul.home_state, u.total_raves,
            EXISTS (SELECT 1 FROM identity_verifications iv WHERE iv.user_id = u.id AND iv.status = 'verified') AS verified
     FROM users u
     LEFT JOIN user_profiles up ON up.user_id = u.id
     LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
     LEFT JOIN user_locations ul ON ul.user_id = u.id
     WHERE u.id = ANY($1::uuid[])`,
    [ids]
  );
  return new Map(r.rows.map((row: PersonCard) => [row.id, row]));
}

async function hydrateCalls(ids: string[]): Promise<Map<string, CallCard>> {
  if (ids.length === 0) return new Map();
  const r = await query(
    `SELECT c.id, c.title, c.poster_id, pu.full_name AS poster_name, ct.craft_name AS target_craft,
            c.start_date::text AS start_date, c.end_date::text AS end_date, c.location_city, c.location_state,
            c.day_rate, c.urgency,
            (SELECT COUNT(*)::int FROM crew_call_applications a WHERE a.crew_call_id = c.id) AS application_count
     FROM crew_calls c
     JOIN users pu ON pu.id = c.poster_id
     LEFT JOIN crafts_taxonomy ct ON ct.id = c.target_craft_id
     WHERE c.id = ANY($1::uuid[]) AND c.status = 'OPEN'`,
    [ids]
  );
  return new Map(r.rows.map((row: CallCard) => [row.id, row]));
}

/** Live data for one page of snapshot entries. Removed, closed or hidden items are dropped here. */
async function hydrate(userId: string, entries: SnapshotItem[]): Promise<FeedItem[]> {
  const hiddenRows = await query(`SELECT item_type, item_id FROM feed_hidden WHERE user_id = $1`, [userId]);
  const hidden = new Set<string>(hiddenRows.rows.map((h: { item_type: ItemType; item_id: string }) => itemKey(h.item_type, h.item_id)));
  const live = entries.filter((e) => !hidden.has(itemKey(e.type, e.id)));
  const [posts, people, calls, ads] = await Promise.all([
    postsService.hydrate(live.filter((e) => e.type === 'post').map((e) => e.id), userId),
    hydratePeople(live.filter((e) => e.type === 'person').map((e) => e.id)),
    hydrateCalls(live.filter((e) => e.type === 'call').map((e) => e.id)),
    hydrateAds(live.filter((e) => e.type === 'ad').map((e) => e.id)),
  ]);
  const postById = new Map(posts.map((p) => [p.id, p]));
  const out: FeedItem[] = [];
  for (const e of live) {
    const data = e.type === 'post' ? postById.get(e.id) : e.type === 'person' ? people.get(e.id) : e.type === 'call' ? calls.get(e.id) : ads.get(e.id);
    if (data) out.push({ type: e.type, id: e.id, reason: e.reason, data });
  }
  await countAdServed(out.filter((i) => i.type === 'ad').map((i) => i.id));
  return out;
}

async function buildSnapshot(userId: string, mode: FeedMode, exclude: ReadonlySet<string>): Promise<SnapshotItem[]> {
  const loaded = await loadViewer(userId);
  const candidates = await generateCandidates(loaded);
  // Posts this member already scrolled past (only recorded while tracking is on) stay out of a fresh session.
  const seen = new Set<string>([...exclude, ...(await eventsService.seenKeys(userId))]);
  const ranked = rankFeed({ viewer: loaded.viewer, candidates, now: Date.now(), mode, seen, limit: SNAPSHOT_SIZE });
  const organic: SnapshotItem[] = ranked.map((r) => ({ type: r.type, id: r.id, reason: r.reason }));
  // Ads are slotted after ranking and never compete with organic items. Only the For you tab carries them.
  if (mode !== 'for_you') return organic;
  const ads = await pickAds(userId, await loadAdCandidates(loaded.viewer));
  return slotAds(organic, ads);
}

export class FeedService {
  /**
   * One page of the ranked feed. No cursor starts a session: rank, freeze the top 120 in Redis for 15 minutes,
   * and page through that snapshot. If Redis cannot store it, the first page is served fresh with no cursor.
   */
  async getFeed(userId: string, opts: { cursor?: string; limit: number; filter: FeedMode }): Promise<FeedPage> {
    const { limit } = opts;
    let filter = opts.filter;
    let snapId: string;
    let offset = 0;
    let snapshot: SnapshotItem[] | null = null;
    let carried = new Set<string>();

    if (opts.cursor) {
      const c: Cursor | null = decodeCursor(opts.cursor);
      if (!c || !FEED_MODES.includes(c.f as FeedMode)) throw new AppError(400, 'That page link is not valid. Refresh the feed.', 'INVALID_CURSOR');
      filter = c.f as FeedMode;
      snapshot = await loadSnapshot(userId, c.s);
      if (snapshot) {
        snapId = c.s;
        offset = c.o;
      } else {
        // Snapshot expired: rebuild once, skipping what this session already showed, and carry on from the top of the new one.
        carried = await loadServed(userId, c.s);
        snapId = randomUUID();
        snapshot = await buildSnapshot(userId, filter, carried);
        if (carried.size > 0) await markServed(userId, snapId, [...carried]);
      }
    } else {
      snapId = randomUUID();
      snapshot = await buildSnapshot(userId, filter, carried);
    }

    const stored = opts.cursor && offset > 0 ? true : await saveSnapshot(userId, snapId, snapshot);
    const canPage = stored || (opts.cursor && offset > 0);

    // Read a few extra so items dropped in hydration (removed, hidden, closed) do not shorten the page.
    const slice = snapshot.slice(offset, offset + limit);
    const items = await hydrate(userId, slice);
    const nextOffset = offset + limit;
    await markServed(userId, snapId, slice.map((e) => itemKey(e.type, e.id)));

    const hasMore = nextOffset < snapshot.length;
    return {
      items,
      cursor: canPage && hasMore ? encodeCursor({ s: snapId, o: nextOffset, f: filter }) : null,
      filter,
      caught_up: !hasMore,
    };
  }

  /** "Not interested". The item never comes back in this member's feed. */
  async hide(userId: string, type: ItemType, id: string): Promise<void> {
    await query(
      `INSERT INTO feed_hidden (user_id, item_type, item_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [userId, type, id]
    );
  }
}

export const feedService = new FeedService();
