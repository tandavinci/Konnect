import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { StorageProvider } from './types';

export interface S3Settings {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
}

export class S3StorageProvider implements StorageProvider {
  private client: S3Client;

  constructor(private settings: S3Settings) {
    this.client = new S3Client({
      region: settings.region,
      endpoint: settings.endpoint || undefined,
      // MinIO and other S3-compatible servers need path-style addressing
      forcePathStyle: Boolean(settings.endpoint),
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.settings.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      })
    );
    return `${this.settings.publicBaseUrl.replace(/\/+$/, '')}/${key}`;
  }
}
