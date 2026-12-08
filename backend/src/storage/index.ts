import { AppError } from '../middleware/errorHandler';
import { S3StorageProvider } from './s3';
import { StorageProvider } from './types';
export type { StorageProvider } from './types';

export type StorageKind = 'public' | 'private';

const providers: Partial<Record<StorageKind, StorageProvider>> = {};

/**
 * Returns the configured storage provider. Fails closed with 503 when
 * the S3 settings are missing; there is no local-disk fallback.
 * 'public' is the anonymous-read bucket (S3_BUCKET). 'private' (S3_PRIVATE_BUCKET)
 * holds unchecked uploads and is never readable without a signed URL.
 */
export function getStorage(kind: StorageKind = 'public'): StorageProvider {
  const cached = providers[kind];
  if (cached) return cached;
  const bucket = kind === 'private' ? process.env.S3_PRIVATE_BUCKET : process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL;
  if (!bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    throw new AppError(503, 'File uploads are not set up on this server yet.', 'STORAGE_NOT_CONFIGURED');
  }
  const created = new S3StorageProvider({
    bucket,
    region: process.env.S3_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || undefined,
    presignEndpoint: process.env.S3_PRESIGN_ENDPOINT || undefined,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl,
  });
  providers[kind] = created;
  return created;
}
