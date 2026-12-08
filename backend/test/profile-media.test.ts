import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { API, app, authed, closeAll, createUser, query, redis, resetAll } from './helpers';
import { CLIP_DIR } from './clips';
import { getStorage } from '../src/storage';

const clip = (name: string) => fs.readFileSync(path.join(CLIP_DIR, name));

async function photo(opts: { w?: number; h?: number; format?: 'jpeg' | 'png' | 'webp'; gps?: boolean; orientation?: number } = {}) {
  let img = sharp({ create: { width: opts.w ?? 200, height: opts.h ?? 100, channels: 3, background: { r: 200, g: 80, b: 20 } } });
  if (opts.gps) {
    img = img.withExif({
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 46/1 29/1', GPSLongitudeRef: 'W', GPSLongitude: '122/1 25/1 9/1' },
    });
  }
  if (opts.orientation) img = img.withMetadata({ orientation: opts.orientation });
  return img[opts.format ?? 'jpeg']().toBuffer();
}

/** Send the file to the presigned POST the way a browser would. */
async function postToStorage(init: { upload: { url: string; fields: Record<string, string> } }, body: Buffer) {
  const form = new FormData();
  for (const [k, v] of Object.entries(init.upload.fields)) form.append(k, v);
  form.append('file', new Blob([new Uint8Array(body)], { type: 'video/mp4' }), 'clip.mp4');
  return fetch(init.upload.url, { method: 'POST', body: form });
}

describe('profile media', () => {
  beforeAll(resetAll);
  afterAll(closeAll);

  describe('stills', () => {
    it('requires a login', async () => {
      expect((await request(app).post(`${API}/profile-media/stills/1`)).status).toBe(401);
    });

    it('stores a 1080 px and a 400 px WebP, strips EXIF GPS and applies orientation', async () => {
      const user = await createUser();
      const input = await photo({ w: 2000, h: 1000, gps: true, orientation: 6 });
      expect((await sharp(input).metadata()).exif).toBeDefined();
      const res = await authed(user.token).post('/profile-media/stills/1').attach('file', input, 'p.jpg');
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ slot: 1, kind: 'still', mime: 'image/webp' });
      const stored = Buffer.from(await (await fetch(res.body.data.url)).arrayBuffer());
      const meta = await sharp(stored).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      // 2000x1000 with orientation 6 is portrait once applied, so it is taller than wide.
      expect(meta.width!).toBeLessThan(meta.height!);
      const thumb = await sharp(Buffer.from(await (await fetch(res.body.data.thumb_url)).arrayBuffer())).metadata();
      expect(thumb.width).toBeLessThanOrEqual(400);
      expect(thumb.exif).toBeUndefined();
    });

    it('replacing a slot deletes the old objects', async () => {
      const user = await createUser();
      const a = authed(user.token);
      const first = (await a.post('/profile-media/stills/2').attach('file', await photo(), 'a.jpg')).body.data;
      expect((await fetch(first.url)).status).toBe(200);
      const second = (await a.post('/profile-media/stills/2').attach('file', await photo({ format: 'png' }), 'b.png')).body.data;
      expect(second.url).not.toBe(first.url);
      expect((await fetch(first.url)).status).toBe(404);
      expect((await fetch(first.thumb_url)).status).toBe(404);
      expect((await fetch(second.url)).status).toBe(200);
      const rows = await query(`SELECT COUNT(*)::int AS n FROM profile_media WHERE user_id = $1 AND slot = 2`, [user.id]);
      expect(rows.rows[0].n).toBe(1);
    });

    it('rejects slot 5, slot 4 for photos, wrong magic bytes, GIF and huge images', async () => {
      const user = await createUser();
      const a = authed(user.token);
      const ok = await photo();
      expect((await a.post('/profile-media/stills/5').attach('file', ok, 'p.jpg')).status).toBe(400);
      expect((await a.post('/profile-media/stills/0').attach('file', ok, 'p.jpg')).status).toBe(400);
      expect((await a.post('/profile-media/stills/4').attach('file', ok, 'p.jpg')).status).toBe(400);
      const fake = await a.post('/profile-media/stills/1').attach('file', Buffer.from('<?php echo 1; ?>'), { filename: 'p.jpg', contentType: 'image/jpeg' });
      expect(fake.status).toBe(400);
      expect(fake.body.error.code).toBe('INVALID_FILE_TYPE');
      const gif = await a.post('/profile-media/stills/1').attach('file', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1'), { filename: 'p.gif', contentType: 'image/gif' });
      expect(gif.status).toBe(400);
      const wide = await photo({ w: 8100, h: 16, format: 'png' });
      const big = await a.post('/profile-media/stills/1').attach('file', wide, 'wide.png');
      expect(big.status).toBe(400);
      expect(big.body.error.code).toBe('IMAGE_TOO_LARGE');
      const none = await a.post('/profile-media/stills/1');
      expect(none.status).toBe(400);
    });

    it('shows ready media on the profile response and removes a slot', async () => {
      const user = await createUser();
      const viewer = await createUser();
      const a = authed(user.token);
      await a.post('/profile-media/stills/3').attach('file', await photo(), 'a.jpg');
      const profile = await authed(viewer.token).get(`/profiles/${user.id}`);
      expect(profile.status).toBe(200);
      expect(profile.body.data.media).toHaveLength(1);
      expect(profile.body.data.media[0]).toMatchObject({ slot: 3, kind: 'still' });
      expect((await a.delete('/profile-media/3')).status).toBe(200);
      expect((await a.delete('/profile-media/3')).status).toBe(404);
      expect((await authed(viewer.token).get(`/profiles/${user.id}`)).body.data.media).toEqual([]);
    });
  });

  describe('video', () => {
    async function upload(token: string, name: string) {
      const body = clip(name);
      const init = await authed(token).post('/profile-media/video/init').send({ mime: 'video/mp4', bytes: body.length });
      expect(init.status).toBe(201);
      const put = await postToStorage(init.body.data, body);
      expect(put.status).toBeLessThan(300);
      return { key: init.body.data.key as string, complete: () => authed(token).post('/profile-media/video/complete').send({ key: init.body.data.key }) };
    }

    it('accepts a 59 second H.264 clip, makes a poster and serves it from the public bucket', async () => {
      const user = await createUser();
      const { key, complete } = await upload(user.token, 'h264-59s.mp4');
      const res = await complete();
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body.data).toMatchObject({ slot: 4, kind: 'video', mime: 'video/mp4' });
      expect(res.body.data.duration_ms).toBeGreaterThan(58_000);
      expect(res.body.data.duration_ms).toBeLessThan(60_500);
      const posterRes = await fetch(res.body.data.poster_url);
      expect(posterRes.status).toBe(200);
      expect((await sharp(Buffer.from(await posterRes.arrayBuffer())).metadata()).format).toBe('jpeg');
      const vid = await fetch(res.body.data.url, { headers: { Range: 'bytes=0-15' } });
      expect(vid.status).toBe(206);
      // The pending object is gone.
      expect(await getStorage('private').head(key)).toBeNull();
      const profile = await authed(user.token).get(`/profiles/${user.id}`);
      expect(profile.body.data.media.find((m: any) => m.slot === 4)).toBeTruthy();
    });

    it('accepts H.264 with AAC audio', async () => {
      const user = await createUser();
      const res = await (await upload(user.token, 'h264-aac-3s.mp4')).complete();
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    });

    it('rejects a 61 second clip with a plain message and deletes the upload', async () => {
      const user = await createUser();
      const { key, complete } = await upload(user.token, 'h264-61s.mp4');
      const res = await complete();
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VIDEO_TOO_LONG');
      expect(res.body.error.message).toBe('That video is 61 seconds. The limit is 60.');
      expect(await getStorage('private').head(key)).toBeNull();
      expect((await query(`SELECT 1 FROM profile_media WHERE user_id = $1`, [user.id])).rows).toHaveLength(0);
    });

    it('rejects HEVC', async () => {
      const user = await createUser();
      const res = await (await upload(user.token, 'hevc-3s.mp4')).complete();
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('UNSUPPORTED_CODEC');
      expect(res.body.error.message).toContain('H.264');
    });

    it('rejects a text file renamed .mp4, an audio-only MP4 and a 1440p clip', async () => {
      const user = await createUser();
      const fake = await (await upload(user.token, 'not-a-video.mp4')).complete();
      expect(fake.status).toBe(400);
      expect(fake.body.error.code).toBe('INVALID_FILE_TYPE');
      const audio = await (await upload(user.token, 'audio-only.mp4')).complete();
      expect(audio.status).toBe(400);
      expect(audio.body.error.message).toContain('no video');
      const big = await (await upload(user.token, 'hd-4k-2s.mp4')).complete();
      expect(big.status).toBe(400);
      expect(big.body.error.code).toBe('VIDEO_TOO_LARGE');
    });

    it('rejects a declared size over 40 MB at init, and storage itself refuses an oversized body', async () => {
      const user = await createUser();
      const a = authed(user.token);
      const over = await a.post('/profile-media/video/init').send({ mime: 'video/mp4', bytes: 41 * 1024 * 1024 });
      expect(over.status).toBe(400);
      expect(over.body.error.code).toBe('FILE_TOO_LARGE');
      expect((await a.post('/profile-media/video/init').send({ mime: 'video/webm', bytes: 1000 })).status).toBe(400);
      // Claim a small file, then send 41 MB: the presigned policy (content-length-range) must refuse it.
      const init = await a.post('/profile-media/video/init').send({ mime: 'video/mp4', bytes: 1000 });
      const res = await postToStorage(init.body.data, Buffer.alloc(41 * 1024 * 1024, 1));
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(await getStorage('private').head(init.body.data.key)).toBeNull();
    });

    it('refuses keys that belong to someone else or point outside the pending prefix', async () => {
      const user = await createUser();
      const other = await createUser();
      const a = authed(user.token);
      const theirs = `profile-media/${other.id}/pending/x.mp4`;
      expect((await a.post('/profile-media/video/complete').send({ key: theirs })).status).toBe(400);
      expect((await a.post('/profile-media/video/complete').send({ key: `profile-media/${user.id}/pending/../../x.mp4` })).status).toBe(400);
      expect((await a.post('/profile-media/video/complete').send({ key: `uploads/${user.id}/x.mp4` })).status).toBe(400);
      const missing = await a.post('/profile-media/video/complete').send({ key: `profile-media/${user.id}/pending/none.mp4` });
      expect(missing.status).toBe(400);
      expect(missing.body.error.code).toBe('UPLOAD_MISSING');
    });

    it('allows 5 video starts a day and then answers 429', async () => {
      const user = await createUser();
      const a = authed(user.token);
      for (let i = 0; i < 5; i++) {
        expect((await a.post('/profile-media/video/init').send({ mime: 'video/mp4', bytes: 1000 })).status).toBe(201);
      }
      expect((await a.post('/profile-media/video/init').send({ mime: 'video/mp4', bytes: 1000 })).status).toBe(429);
    });

    it('answers 503 try again when both ffmpeg slots are taken', async () => {
      const user = await createUser();
      const { key, complete } = await upload(user.token, 'h264-aac-3s.mp4');
      await redis.set('sem:ffmpeg', '2', 'EX', 30);
      const res = await complete();
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('MEDIA_BUSY');
      await redis.del('sem:ffmpeg');
      expect(await getStorage('private').head(key)).not.toBeNull();
      expect((await complete()).status).toBe(201);
    });

    it('private bucket objects are not readable anonymously, public ones are', async () => {
      const user = await createUser();
      const body = clip('h264-aac-3s.mp4');
      const init = await authed(user.token).post('/profile-media/video/init').send({ mime: 'video/mp4', bytes: body.length });
      await postToStorage(init.body.data, body);
      const endpoint = process.env.S3_ENDPOINT!.replace(/\/+$/, '');
      const anonPrivate = await fetch(`${endpoint}/${process.env.S3_PRIVATE_BUCKET}/${init.body.data.key}`);
      expect(anonPrivate.status).toBe(403);
      const done = await authed(user.token).post('/profile-media/video/complete').send({ key: init.body.data.key });
      const anonPublic = await fetch(done.body.data.url);
      expect(anonPublic.status).toBe(200);
      console.log(`anonymous GET private object: ${anonPrivate.status}; anonymous GET public object: ${anonPublic.status}`);
    });
  });
});
