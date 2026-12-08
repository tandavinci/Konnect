import { api, ActivityEvent, ActivityEventType } from './api';

/**
 * Activity batcher. Tracking is OFF unless the member turned it on in Settings > Activity. With it off,
 * only explicit actions (react, comment, apply, hide, report, ad_click) are sent; impressions, dwell and
 * skips are never queued. The server checks consent again.
 */
const FUNCTIONAL: ActivityEventType[] = ['react', 'comment', 'apply', 'hide', 'report', 'message_start', 'ad_click'];
const FLUSH_MS = 10_000;
const MAX_BATCH = 50;
const DWELL_CAP_MS = 30_000;

let consent = false;
let queue: ActivityEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function uuid(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function setTrackingConsent(on: boolean) {
  consent = on;
  if (!on) queue = queue.filter((e) => FUNCTIONAL.includes(e.type));
}

export function trackingConsent() {
  return consent;
}

export async function flush(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  if (queue.length === 0) return;
  const batch = queue.slice(0, MAX_BATCH);
  queue = queue.slice(MAX_BATCH);
  try {
    await api.sendEvents(batch);
  } catch {
    // Best effort: a failed batch is dropped, never retried in a loop.
  }
  if (queue.length > 0) schedule();
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; void flush(); }, FLUSH_MS);
}

export function track(type: ActivityEventType, targetType: ActivityEvent['target_type'], targetId: string, value?: number) {
  if (!FUNCTIONAL.includes(type) && !consent) return;
  const event: ActivityEvent = { id: uuid(), type, target_type: targetType, target_id: targetId };
  if (type === 'dwell') event.value = Math.min(Math.max(0, Math.round(value ?? 0)), DWELL_CAP_MS);
  queue.push(event);
  if (queue.length >= MAX_BATCH) void flush();
  else schedule();
}

/**
 * Feed viewability. Feed passes FlatList's viewable post ids (50 percent visible for 500 ms, set on the list).
 * The first time a post becomes viewable it counts as an impression; when it leaves, its dwell time is sent.
 * Nothing happens while tracking is off.
 */
const visibleSince = new Map<string, number>();
const impressed = new Set<string>();

export function updateVisiblePosts(ids: string[], now: number = Date.now()) {
  if (!consent) { visibleSince.clear(); return; }
  const current = new Set(ids);
  for (const id of ids) {
    if (!visibleSince.has(id)) visibleSince.set(id, now);
    if (!impressed.has(id)) { impressed.add(id); track('impression', 'post', id); }
  }
  for (const [id, since] of [...visibleSince]) {
    if (current.has(id)) continue;
    visibleSince.delete(id);
    track('dwell', 'post', id, now - since);
  }
}
