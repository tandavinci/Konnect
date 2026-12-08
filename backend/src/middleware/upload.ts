import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { AppError } from './errorHandler';
import { getStorage } from '../storage';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export interface DetectedImage {
  ext: 'jpg' | 'png' | 'webp' | 'gif';
  mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
}

/** Identify an image by its leading bytes. The client-sent MIME type and file name are ignored. */
export function detectImageType(buf: Buffer): DetectedImage | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf.length >= 6) {
    const head = buf.subarray(0, 6).toString('ascii');
    if (head === 'GIF87a' || head === 'GIF89a') return { ext: 'gif', mime: 'image/gif' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

export interface StoredFile {
  url: string;
  key: string;
  size: number;
  mimetype: string;
}

/** Validate a buffered upload by magic bytes and write it to the storage provider. */
export async function storeImage(userId: string, file: Express.Multer.File): Promise<StoredFile> {
  const detected = detectImageType(file.buffer);
  if (!detected) {
    throw new AppError(400, 'That file is not a JPEG, PNG, WebP or GIF image.', 'INVALID_FILE_TYPE');
  }
  const storage = getStorage();
  const key = `uploads/${userId}/${uuidv4()}.${detected.ext}`;
  const url = await storage.put(key, file.buffer, detected.mime);
  return { url, key, size: file.size, mimetype: detected.mime };
}

// Files are held in memory (max 5MB each) and never touch local disk.
const memory = multer.memoryStorage();

// Single file upload (headshot)
export const uploadSingle = multer({
  storage: memory,
  limits: { fileSize: MAX_FILE_SIZE },
}).single('file');

// Multiple files upload (portfolio images, max 10)
export const uploadMultiple = multer({
  storage: memory,
  limits: { fileSize: MAX_FILE_SIZE },
}).array('files', 10);

// Post images: up to 4 per post, 5 MB each, field name "images".
export const uploadPostImages = multer({
  storage: memory,
  limits: { fileSize: MAX_FILE_SIZE, files: 4 },
}).array('images', 4);