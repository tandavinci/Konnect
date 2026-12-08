/**
 * Demo mode: profile media (3 stills + 1 video). In memory, stateful until restart.
 * Nothing is stored: stills get an inline placeholder image and the video is a placeholder entry.
 * Response shapes match the real API; backend/test/demo-parity.test.ts compares them.
 */
import { Router, Request, Response } from 'express';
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

export function demoMediaFor(userId: string): MediaItem[] {
  return [...(store.get(userId)?.values() ?? [])].sort((a, b) => a.slot - b.slot);
}

export function mountMediaRoutes(router: Router, ctx: { requireUser: (req: Request, res: Response) => any }) {
  const err = (res: Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
  const slots = (userId: string) => {
    if (!store.has(userId)) store.set(userId, new Map());
    return store.get(userId)!;
  };

  router.get('/profile-media', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    res.json({ data: demoMediaFor(user.id) });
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
