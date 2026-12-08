import { getStorage } from '../storage';

const PENDING_MAX_AGE_MS = 60 * 60 * 1000;

/** Delete video uploads that were started but never completed (older than one hour). Returns how many were removed. */
export async function cleanPendingUploads(now: number = Date.now()): Promise<number> {
  const priv = getStorage('private');
  const objects = await priv.list('profile-media/');
  let removed = 0;
  for (const o of objects) {
    if (!o.key.includes('/pending/')) continue;
    if (o.lastModified && now - o.lastModified.getTime() < PENDING_MAX_AGE_MS) continue;
    await priv.delete(o.key);
    removed += 1;
  }
  return removed;
}

if (require.main === module) {
  cleanPendingUploads()
    .then((n) => {
      console.log(`Removed ${n} stale pending uploads`);
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
