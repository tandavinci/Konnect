/**
 * Demo mode: profile media (3 stills + 1 video). In memory, stateful until restart.
 * Nothing is stored: stills get an inline placeholder image and the video is a placeholder entry.
 * Response shapes match the real API; backend/test/demo-parity.test.ts compares them.
 */
import { Router, Request, Response } from 'express';
import path from 'path';
import { randomUUID } from 'crypto';
import { validate } from '../middleware/validate';
import { uploadSingle } from '../middleware/upload';
import { slotParam, videoCompleteSchema, videoInitSchema, MAX_VIDEO_BYTES } from '../validators/profile-media.validators';
import type { MediaItem } from '../services/profile-media.service';

const store = new Map<string, Map<number, MediaItem>>();
const issuedKeys = new Map<string, string>(); // key -> userId

const placeholder = (label: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><rect width="100%" height="100%" fill="#222326"/><text x="50%" y="50%" fill="#F7F6F2" font-size="48" text-anchor="middle">${label}</text></svg>`
  )}`;

const ASSET_PREFIX = '/api/v1/demo-assets/';
/** Seeded media points at assets this server serves; clients on another origin need an absolute URL. */
const abs = (origin: string | undefined, url: string | null) => (origin && url && url.startsWith(ASSET_PREFIX) ? origin + url : url);
export function demoMediaFor(userId: string, origin?: string): MediaItem[] {
  return [...(store.get(userId)?.values() ?? [])].sort((a, b) => a.slot - b.slot)
    .map((m) => ({ ...m, url: abs(origin, m.url) as string, thumb_url: abs(origin, m.thumb_url), poster_url: abs(origin, m.poster_url) }));
}

// Flat-colour film frames drawn on request, so the demo needs no image files and never loads anything remote.
const FRAMES = [
  { bg: '#13294B', sun: '#FE5000', ground: '#0D0D0F' },
  { bg: '#222326', sun: '#FF9E1B', ground: '#000000' },
  { bg: '#0D0D0F', sun: '#F7F6F2', ground: '#13294B' },
];
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
function frameSvg(n: number, name: string, caption: string) {
  const f = FRAMES[(n - 1) % FRAMES.length];
  const text = (y: number, size: number, fill: string, s: string) => `<text x="48" y="${y}" fill="${fill}" font-family="Arial, sans-serif" font-size="${size}">${esc(s)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720" viewBox="0 0 1080 720">`
    + `<rect width="1080" height="720" fill="${f.bg}"/><circle cx="${300 + n * 180}" cy="300" r="90" fill="${f.sun}"/>`
    + `<rect y="470" width="1080" height="250" fill="${f.ground}"/><rect width="1080" height="64" fill="#000"/><rect y="656" width="1080" height="64" fill="#000"/>`
    + `${text(560, 44, '#F7F6F2', caption)}${text(610, 28, '#8E9099', `${name} - sample frame`)}</svg>`;
}
const CAPTIONS = ['Golden hour, wide', 'Night interior', 'Rooftop, blue hour'];
const asset = (kind: string, n: number, name: string) => `${ASSET_PREFIX}${kind}/${n}.svg?name=${encodeURIComponent(name)}`;
/** Gives a demo user the full set: 3 stills and 1 video with a poster. Only called for seeded users. */
export function seedDemoMedia(userId: string, name: string, stills = 3, video = true): void {
  const seeded = new Map<number, MediaItem>();
  for (let n = 1; n <= stills; n++) {
    const url = asset('still', n, name);
    seeded.set(n, { slot: n, kind: 'still', url, thumb_url: url, poster_url: null, mime: 'image/svg+xml', width: 1080, height: 720, duration_ms: null });
  }
  if (video) {
    seeded.set(4, { slot: 4, kind: 'video', url: `${ASSET_PREFIX}video/showreel-sample.mp4`, thumb_url: null, poster_url: asset('poster', 1, name), mime: 'video/mp4', width: 640, height: 360, duration_ms: 4000 });
  }
  store.set(userId, seeded);
}

export function mountMediaRoutes(router: Router, ctx: { requireUser: (req: Request, res: Response) => any }) {
  const err = (res: Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
  const slots = (userId: string) => {
    if (!store.has(userId)) store.set(userId, new Map());
    return store.get(userId)!;
  };

  // Assets for seeded demo media. Public like the real bucket; cross-origin so the web and Expo apps can show them.
  const assetHeaders = (res: Response) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin').setHeader('Cache-Control', 'public, max-age=3600');
  router.get('/demo-assets/:kind(still|poster)/:n.svg', (req: Request, res: Response) => {
    const n = Math.min(3, Math.max(1, Number(req.params.n) || 1));
    const name = String(req.query.name ?? 'Demo').slice(0, 60);
    assetHeaders(res).type('image/svg+xml').send(frameSvg(n, name, req.params.kind === 'poster' ? 'Showreel' : CAPTIONS[n - 1]));
  });
  router.get('/demo-assets/video/showreel-sample.mp4', (_req: Request, res: Response) => {
    assetHeaders(res).sendFile(path.join(__dirname, 'assets', 'showreel-sample.mp4'));
  });
  router.get('/profile-media', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    res.json({ data: demoMediaFor(user.id, `${req.protocol}://${req.get('host')}`) });
  });

  router.post('/profile-media/stills/:slot', validate(slotParam, 'params'), (req: Request, res: Response, next) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    uploadSingle(req, res, (e: any) => {
      if (e) return next(e);
      const slot = Number(req.params.slot);
      if (slot > 3) return err(res, 400, 'INVALID_SLOT', 'Photos go in slots 1 to 3. Slot 4 is the video.');
      if (!req.file) return err(res, 400, 'FILE_REQUIRED', 'Choose a photo to upload.');
      const url = placeholder(`Still ${slot}`);
      const item: MediaItem = {
        slot, kind: 'still', url, thumb_url: url, poster_url: null, mime: 'image/webp', width: 1080, height: 720, duration_ms: null,
      };
      slots(user.id).set(slot, item);
      res.status(201).json({ data: item });
    });
  });

  router.post('/profile-media/video/init', validate(videoInitSchema), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    if (req.body.bytes > MAX_VIDEO_BYTES) return err(res, 400, 'FILE_TOO_LARGE', 'That file is over 40 MB. The limit is 40 MB.');
    const key = `profile-media/${user.id}/pending/${randomUUID()}.mp4`;
    issuedKeys.set(key, user.id);
    res.status(201).json({ data: { key, upload: {
      url: 'about:blank',
      fields: {
        key, bucket: 'demo-private', 'Content-Type': req.body.mime, Policy: 'demo', 'X-Amz-Algorithm': 'demo',
        'X-Amz-Credential': 'demo', 'X-Amz-Date': 'demo', 'X-Amz-Signature': 'demo',
      },
    }, max_bytes: MAX_VIDEO_BYTES, expires_in: 600 } });
  });

  router.post('/profile-media/video/complete', validate(videoCompleteSchema), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const key: string = req.body.key;
    if (!key.startsWith(`profile-media/${user.id}/pending/`)) return err(res, 400, 'INVALID_KEY', 'That upload does not belong to your account.');
    // Demo mode cannot receive a file, so only a key from init (with nothing uploaded) reaches this point.
    if (issuedKeys.get(key) !== user.id) return err(res, 400, 'UPLOAD_MISSING', 'We did not receive that upload. Start again.');
    issuedKeys.delete(key);
    const item: MediaItem = {
      slot: 4, kind: 'video', url: '', thumb_url: null, poster_url: placeholder('Video'), mime: 'video/mp4', width: 1280, height: 720, duration_ms: 30_000,
    };
    slots(user.id).set(4, item);
    res.status(201).json({ data: item });
  });

  router.delete('/profile-media/:slot', validate(slotParam, 'params'), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    if (!slots(user.id).delete(Number(req.params.slot))) return err(res, 404, 'NOT_FOUND', 'That slot is already empty.');
    res.json({ data: { removed: true } });
  });
}
