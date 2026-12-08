import { redis, isRedisConnected } from '../config/redis';
import { SNAPSHOT_TTL_SECONDS } from './weights';
import { ItemType, Reason } from './types';

export interface SnapshotItem {
  type: ItemType | 'ad';
  id: string;
  reason: Reason;
}

const snapKey = (userId: string, snapId: string) => `feed:snap:${userId}:${snapId}`;
const servedKey = (userId: string, snapId: string) => `feed:served:${userId}:${snapId}`;
// Served ids live a little longer than the snapshot so a rebuild after expiry can skip repeats.
const SERVED_TTL_SECONDS = 60 * 60;

/** A snapshot freezes the ranked order for one session so a cursor stays stable. Returns false if it could not be stored. */
export async function saveSnapshot(userId: string, snapId: string, items: SnapshotItem[]): Promise<boolean> {
  if (!isRedisConnected()) return false;
  try {
    await redis.set(snapKey(userId, snapId), JSON.stringify(items), 'EX', SNAPSHOT_TTL_SECONDS);
    return true;
  } catch {
    return false;
  }
}

export async function loadSnapshot(userId: string, snapId: string): Promise<SnapshotItem[] | null> {
  if (!isRedisConnected()) return null;
  try {
    const raw = await redis.get(snapKey(userId, snapId));
    return raw ? (JSON.parse(raw) as SnapshotItem[]) : null;
  } catch {
    return null;
  }
}

export async function markServed(userId: string, snapId: string, keys: string[]): Promise<void> {
  if (keys.length === 0 || !isRedisConnected()) return;
  try {
    const key = servedKey(userId, snapId);
    await redis.sadd(key, ...keys);
    await redis.expire(key, SERVED_TTL_SECONDS);
  } catch {
    // Served tracking is a nicety; losing it only means a rebuild may repeat an item.
  }
}

export async function loadServed(userId: string, snapId: string): Promise<Set<string>> {
  if (!isRedisConnected()) return new Set();
  try {
    return new Set(await redis.smembers(servedKey(userId, snapId)));
  } catch {
    return new Set();
  }
}

export interface Cursor {
  s: string; // snapshot id
  o: number; // offset into the snapshot
  f: string; // filter
}

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString('base64url');
}

export function decodeCursor(value: string): Cursor | null {
  try {
    const c = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof c?.s === 'string' && Number.isInteger(c?.o) && c.o >= 0 && typeof c?.f === 'string') return c;
    return null;
  } catch {
    return null;
  }
}
