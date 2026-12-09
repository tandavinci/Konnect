import fs from 'fs';
import os from 'os';
import path from 'path';
import { pipeline } from 'stream/promises';
import { v4 as uuidv4 } from 'uuid';
import type { Metadata, OutputInfo } from 'sharp';
import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { detectImageType } from '../middleware/upload';
import { getStorage } from '../storage';
import { acquireMediaSlot } from '../media/semaphore';
import { posterFrame, probe } from '../media/ffmpeg';
import { MAX_VIDEO_BYTES } from '../validators/profile-media.validators';

export const MAX_VIDEO_SECONDS = 60;
const DURATION_TOLERANCE = 0.5;
const MAX_STILL_SIDE = 8000;
const FTYP_BRANDS = new Set(['isom', 'iso2', 'mp41', 'mp42', 'qt  ', 'avc1', 'M4V ', 'dash']);

export interface MediaItem {
  slot: number;
  kind: 'still' | 'video';
  url: string;
  thumb_url: string | null;
  poster_url: string | null;
  mime: string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
}

const COLUMNS = 'slot, kind, url, thumb_url, poster_url, mime, width, height, duration_ms';

interface Stored {
  storage_key: string;
  extra_keys: string[];
}

export class ProfileMediaService {
  /** Ready items for a profile, in slot order. */
  async list(userId: string): Promise<MediaItem[]> {
    const r = await query(
      `SELECT ${COLUMNS} FROM profile_media WHERE user_id = $1 AND status = 'ready' ORDER BY slot`,
      [userId]
    );
    return r.rows;
  }

  private async removeStored(rows: Stored[]): Promise<void> {
    const storage = getStorage();
    for (const row of rows) {
      for (const key of [row.storage_key, ...row.extra_keys]) {
        await storage.delete(key).catch(() => {});
      }
    }
  }

  private async upsert(
    userId: string,
    v: {
      slot: number; kind: 'still' | 'video'; url: string; thumb_url: string | null; poster_url: string | null;
      storage_key: string; extra_keys: string[]; mime: string; bytes: number; width: number | null;
      height: number | null; duration_ms: number | null;
    }
  ): Promise<MediaItem> {
    const old = await query(`SELECT storage_key, extra_keys FROM profile_media WHERE user_id = $1 AND slot = $2`, [userId, v.slot]);
    const r = await query(
      `INSERT INTO profile_media (user_id, slot, kind, url, thumb_url, poster_url, storage_key, extra_keys, mime, bytes, width, height, duration_ms, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'ready')
       ON CONFLICT (user_id, slot) DO UPDATE SET
         kind = EXCLUDED.kind, url = EXCLUDED.url, thumb_url = EXCLUDED.thumb_url, poster_url = EXCLUDED.poster_url,
         storage_key = EXCLUDED.storage_key, extra_keys = EXCLUDED.extra_keys, mime = EXCLUDED.mime, bytes = EXCLUDED.bytes,
         width = EXCLUDED.width, height = EXCLUDED.height, duration_ms = EXCLUDED.duration_ms, status = 'ready', created_at = NOW()
       RETURNING ${COLUMNS}`,
      [userId, v.slot, v.kind, v.url, v.thumb_url, v.poster_url, v.storage_key, v.extra_keys, v.mime, v.bytes, v.width, v.height, v.duration_ms]
    );
    await this.removeStored(old.rows);
    return r.rows[0];
  }

  async remove(userId: string, slot: number): Promise<void> {
    const r = await query(`DELETE FROM profile_media WHERE user_id = $1 AND slot = $2 RETURNING storage_key, extra_keys`, [userId, slot]);
    if (r.rows.length === 0) throw new AppError(404, 'That slot is already empty.', 'NOT_FOUND');
    await this.removeStored(r.rows);
  }

  /** Slots 1-3. EXIF (including GPS) is dropped, orientation is applied, output is WebP at 1080 and 400 px. */
  async putStill(userId: string, slot: number, file: Express.Multer.File | undefined): Promise<MediaItem> {
    if (slot < 1 || slot > 3) throw new AppError(400, 'Photos go in slots 1 to 3. Slot 4 is the video.', 'INVALID_SLOT');
    if (!file) throw new AppError(400, 'Choose a photo to upload.', 'FILE_REQUIRED');
    const detected = detectImageType(file.buffer);
    if (!detected || detected.ext === 'gif') {
      throw new AppError(400, 'Photos must be JPEG, PNG or WebP.', 'INVALID_FILE_TYPE');
    }
    // Loaded on first use: the native module is only needed when someone uploads a photo.
    const sharp = (await import('sharp')).default;
    let meta: Metadata;
    try {
      meta = await sharp(file.buffer, { limitInputPixels: MAX_STILL_SIDE * MAX_STILL_SIDE }).metadata();
    } catch {
      throw new AppError(400, 'We could not read that photo. Try another file.', 'INVALID_FILE_TYPE');
    }
    if (!meta.width || !meta.height || meta.width > MAX_STILL_SIDE || meta.height > MAX_STILL_SIDE) {
      throw new AppError(400, 'That photo is larger than 8000 px on one side. Resize it and try again.', 'IMAGE_TOO_LARGE');
    }
    let main: { data: Buffer; info: OutputInfo };
    let thumb: Buffer;
    try {
      const base = () => sharp(file.buffer, { limitInputPixels: MAX_STILL_SIDE * MAX_STILL_SIDE }).rotate();
      main = await base().resize({ width: 1080, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
      thumb = await base().resize({ width: 400, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    } catch {
      throw new AppError(400, 'We could not read that photo. Try another file.', 'INVALID_FILE_TYPE');
    }
    const storage = getStorage();
    const id = uuidv4();
    const mainKey = `profile-media/${userId}/${slot}-${id}.webp`;
    const thumbKey = `profile-media/${userId}/${slot}-${id}-400.webp`;
    const url = await storage.put(mainKey, main.data, 'image/webp');
    const thumbUrl = await storage.put(thumbKey, thumb, 'image/webp');
    return this.upsert(userId, {
      slot, kind: 'still', url, thumb_url: thumbUrl, poster_url: null, storage_key: mainKey, extra_keys: [thumbKey],
      mime: 'image/webp', bytes: main.data.length, width: main.info.width, height: main.info.height, duration_ms: null,
    });
  }

  /** Step 1 of the video upload: a presigned POST straight to the private bucket. */
  async videoInit(userId: string, mime: string, bytes: number) {
    if (bytes > MAX_VIDEO_BYTES) {
      throw new AppError(400, `That file is ${Math.ceil(bytes / 1024 / 1024)} MB. The limit is 40 MB.`, 'FILE_TOO_LARGE');
    }
    const key = `profile-media/${userId}/pending/${uuidv4()}.mp4`;
    const post = await getStorage('private').presignPost(key, { maxBytes: MAX_VIDEO_BYTES, contentType: mime, expiresSeconds: 600 });
    return { key, upload: post, max_bytes: MAX_VIDEO_BYTES, expires_in: 600 };
  }

  /** Step 2: check the uploaded object, build a poster, move it to the public bucket, fill slot 4. */
  async videoComplete(userId: string, key: string): Promise<MediaItem> {
    const prefix = `profile-media/${userId}/pending/`;
    if (!key.startsWith(prefix) || key.includes('..') || !/^[A-Za-z0-9._\-/]+$/.test(key)) {
      throw new AppError(400, 'That upload does not belong to your account.', 'INVALID_KEY');
    }
    const priv = getStorage('private');
    const pub = getStorage();
    const reject = async (message: string, code: string): Promise<never> => {
      await priv.delete(key).catch(() => {});
      throw new AppError(400, message, code);
    };

    const head = await priv.head(key);
    if (!head) throw new AppError(400, 'We did not receive that upload. Start again.', 'UPLOAD_MISSING');
    if (head.size > MAX_VIDEO_BYTES) {
      return reject(`That file is ${Math.ceil(head.size / 1024 / 1024)} MB. The limit is 40 MB.`, 'FILE_TOO_LARGE');
    }
    const first = await priv.getRange(key, 0, 4095);
    const brand = first.length >= 12 && first.subarray(4, 8).toString('latin1') === 'ftyp' ? first.subarray(8, 12).toString('latin1') : null;
    if (!brand || !FTYP_BRANDS.has(brand)) {
      return reject('That file is not an MP4 or MOV video.', 'INVALID_FILE_TYPE');
    }

    const release = await acquireMediaSlot();
    let scratch: string | null = null;
    let poster: Buffer;
    let info: { width: number; height: number; durationMs: number };
    try {
      // ffprobe and ffmpeg read a scratch copy, not a URL: the bundled static Linux builds crash when they
      // resolve a hostname (checked in a node:20 container). The copy is at most 40 MB and deleted below.
      const localPath = path.join(os.tmpdir(), `konnect-check-${uuidv4()}.mp4`);
      scratch = localPath;
      await pipeline(await priv.getStream(key), fs.createWriteStream(localPath));
      let probed;
      try {
        probed = await probe(localPath);
      } catch {
        return await reject('We could not read that video. Try exporting it again as an MP4.', 'VIDEO_UNREADABLE');
      }
      const video = probed.streams.find((s) => s.codec_type === 'video');
      if (!video) return await reject('That file has no video in it.', 'INVALID_FILE_TYPE');
      if (video.codec_name !== 'h264') {
        const name = video.codec_name === 'hevc' ? 'HEVC (H.265)' : (video.codec_name ?? 'an unknown codec').toUpperCase();
        return await reject(`That video uses ${name}. Export it as an H.264 MP4 and try again.`, 'UNSUPPORTED_CODEC');
      }
      const audio = probed.streams.filter((s) => s.codec_type === 'audio');
      if (audio.some((a) => a.codec_name !== 'aac')) {
        return await reject('That video has an audio format we cannot play everywhere. Export it with AAC audio.', 'UNSUPPORTED_AUDIO');
      }
      const w = video.width ?? 0;
      const h = video.height ?? 0;
      if (Math.max(w, h) > 1920 || Math.min(w, h) > 1080) {
        return await reject(`That video is ${w} x ${h}. The limit is 1920 x 1080.`, 'VIDEO_TOO_LARGE');
      }
      const seconds = Number(probed.format.duration ?? video.duration ?? 0);
      if (!(seconds > 0)) return await reject('We could not read the length of that video.', 'VIDEO_UNREADABLE');
      if (seconds > MAX_VIDEO_SECONDS + DURATION_TOLERANCE) {
        return await reject(`That video is ${Math.round(seconds)} seconds. The limit is ${MAX_VIDEO_SECONDS}.`, 'VIDEO_TOO_LONG');
      }
      try {
        poster = await posterFrame(localPath, Math.min(1, seconds / 2));
      } catch {
        return await reject('We could not read that video. Try exporting it again as an MP4.', 'VIDEO_UNREADABLE');
      }
      info = { width: w, height: h, durationMs: Math.round(seconds * 1000) };
    } finally {
      if (scratch) await fs.promises.unlink(scratch).catch(() => {});
      await release();
    }

    const id = uuidv4();
    const finalKey = `profile-media/${userId}/4-${id}.mp4`;
    const posterKey = `profile-media/${userId}/4-${id}-poster.jpg`;
    const posterUrl = await pub.put(posterKey, poster, 'image/jpeg');
    await priv.copy(key, finalKey, pub.bucket);
    await priv.delete(key).catch(() => {});
    const base = posterUrl.slice(0, posterUrl.length - posterKey.length);
    return this.upsert(userId, {
      slot: 4, kind: 'video', url: `${base}${finalKey}`, thumb_url: null, poster_url: posterUrl, storage_key: finalKey,
      extra_keys: [posterKey], mime: 'video/mp4', bytes: head.size, width: info.width, height: info.height, duration_ms: info.durationMs,
    });
  }
}

export const profileMediaService = new ProfileMediaService();
