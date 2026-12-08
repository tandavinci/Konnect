import { AppError } from '../middleware/errorHandler';
import { S3StorageProvider } from './s3';
import { StorageProvider } from './types';

export type { StorageProvider } from './types';

let provider: StorageProvider | null = null;

/**
 * Returns the configured storage provider. Fails closed with 503 when
 * the S3 settings are missing; there is no local-disk fallback.
 */
export function getStorage(): StorageProvider {
  if (provider) return provider;
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL;
  if (!bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    throw new AppError(503, 'File uploads are not set up on this server yet.', 'STORAGE_NOT_CONFIGURED');
  }
  provider = new S3StorageProvider({
    bucket,
    region: process.env.S3_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || undefined,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl,
  });
  return provider;
}
