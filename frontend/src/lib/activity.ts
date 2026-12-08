import { api, ActivityEvent, ActivityEventType } from './api';

/**
 * Activity batcher. Tracking is OFF unless the member turned it on in Settings > Activity. With it off,
 * only explicit actions (react, hide, comment, apply, report, ad_click) are sent; impressions, dwell and
 * skips are never queued. The server checks consent again, this is the first line.
 */
const FUNCTIONAL: ActivityEventType[] = ['react', 'comment', 'apply', 'hide', 'report', 'message_start', 'ad_click'];
const FLUSH_MS = 10_000;
const MAX_BATCH = 50;
const DWELL_CAP_MS = 30_000;

let consent = false;
let queue: ActivityEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let hooked = false;

const uuid = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      }));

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
    // Activity is best effort. A refused or failed batch is dropped, never retried in a loop.
  }
  if (queue.length > 0) schedule();
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; void flush(); }, FLUSH_MS);
}

function hook() {
  if (hooked || typeof window === 'undefined') return;
  hooked = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
  window.addEventListener('pagehide', () => { void flush(); });
}

export function track(type: ActivityEventType, targetType: ActivityEvent['target_type'], targetId: string, value?: number) {
  if (!FUNCTIONAL.includes(type) && !consent) return;
  hook();
  const event: ActivityEvent = { id: uuid(), type, target_type: targetType, target_id: targetId };
  if (type === 'dwell') event.value = Math.min(Math.max(0, Math.round(value ?? 0)), DWELL_CAP_MS);
  queue.push(event);
  if (queue.length >= MAX_BATCH) void flush();
  else schedule();
}

/**
 * Watch one feed item. Calls onSeen after it has been at least half visible for 500 ms (impression), then sends
 * dwell when it leaves view (skip if it was visible under a second). Returns a stop function.
 * Does nothing at all while tracking is off.
 */
export function observePost(el: HTMLElement, postId: string): () => void {
  if (!consent || typeof IntersectionObserver === 'undefined') return () => {};
  let visibleSince: number | null = null;
  let impressionTimer: ReturnType<typeof setTimeout> | null = null;
  let counted = false;
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        visibleSince = Date.now();
        impressionTimer = setTimeout(() => {
          if (!counted) { counted = true; track('impression', 'post', postId); }
        }, 500);
      } else if (visibleSince !== null) {
        if (impressionTimer) clearTimeout(impressionTimer);
        const ms = Date.now() - visibleSince;
        visibleSince = null;
        if (counted) track('dwell', 'post', postId, ms);
        else if (ms < 1000) track('skip', 'post', postId);
      }
    }
  }, { threshold: [0, 0.5] });
  io.observe(el);
  return () => {
    if (impressionTimer) clearTimeout(impressionTimer);
    io.disconnect();
  };
}
