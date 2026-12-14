import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
  CopyObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { PresignedPost, StorageProvider, StoredObjectInfo } from './types';

export interface S3Settings {
  bucket: string;
  region: string;
  endpoint?: string;
  /** Host that browsers and phones use to reach the bucket when it differs from `endpoint` (LAN or proxy). */
  presignEndpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
}

function makeClient(settings: S3Settings, endpoint: string | undefined): S3Client {
  return new S3Client({
    region: settings.region,
    endpoint: endpoint || undefined,
    // MinIO and other S3-compatible servers need path-style addressing
    forcePathStyle: Boolean(endpoint),
    credentials: {
      accessKeyId: settings.accessKeyId,
      secretAccessKey: settings.secretAccessKey,
    },
  });
}

export class S3StorageProvider implements StorageProvider {
  private client: S3Client;
  private presignClient: S3Client;
  readonly bucket: string;

  /** `client` is injectable so unit tests can use a fake without a network. */
  constructor(private settings: S3Settings, client?: Pick<S3Client, 'send'>) {
    this.bucket = settings.bucket;
    this.client = (client as S3Client) ?? makeClient(settings, settings.endpoint);
    this.presignClient = client
      ? (client as S3Client)
      : settings.presignEndpoint
        ? makeClient(settings, settings.presignEndpoint)
        : this.client;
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

  async head(key: string): Promise<StoredObjectInfo | null> {
    try {
      const out = await this.client.send(new HeadObjectCommand({ Bucket: this.settings.bucket, Key: key }));
      return { size: Number(out.ContentLength ?? 0), contentType: out.ContentType, lastModified: out.LastModified };
    } catch (err: any) {
      if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }

  async getStream(key: string): Promise<NodeJS.ReadableStream> {
    const out = await this.client.send(new GetObjectCommand({ Bucket: this.settings.bucket, Key: key }));
    return out.Body as NodeJS.ReadableStream;
  }

  async getRange(key: string, start: number, end: number): Promise<Buffer> {
    const out = await this.client.send(
      new GetObjectCommand({ Bucket: this.settings.bucket, Key: key, Range: `bytes=${start}-${end}` })
    );
    const bytes = await out.Body!.transformToByteArray();
    return Buffer.from(bytes);
  }

  async copy(fromKey: string, toKey: string, toBucket?: string): Promise<void> {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: toBucket ?? this.settings.bucket,
        Key: toKey,
        CopySource: `${this.settings.bucket}/${fromKey.split('/').map(encodeURIComponent).join('/')}`,
      })
    );
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.settings.bucket, Key: key }));
  }

  async list(prefix: string): Promise<Array<{ key: string; lastModified: Date | undefined }>> {
    const found: Array<{ key: string; lastModified: Date | undefined }> = [];
    let token: string | undefined;
    do {
      const out: any = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.settings.bucket, Prefix: prefix, ContinuationToken: token })
      );
      for (const o of out.Contents ?? []) found.push({ key: o.Key, lastModified: o.LastModified });
      token = out.IsTruncated ? out.NextContinuationToken : undefined;
    } while (token);
    return found;
  }

  async presignPost(
    key: string,
    opts: { maxBytes: number; minBytes?: number; contentType: string; expiresSeconds?: number }
  ): Promise<PresignedPost> {
    const { url, fields } = await createPresignedPost(this.presignClient, {
      Bucket: this.settings.bucket,
      Key: key,
      Conditions: [
        ['content-length-range', opts.minBytes ?? 1, opts.maxBytes],
        ['eq', '$Content-Type', opts.contentType],
      ],
      Fields: { 'Content-Type': opts.contentType },
      Expires: opts.expiresSeconds ?? 600,
    });
    return { url, fields };
  }

  async presignGet(key: string, ttlSeconds: number): Promise<string> {
    return getSignedUrl(this.presignClient, new GetObjectCommand({ Bucket: this.settings.bucket, Key: key }), {
      expiresIn: ttlSeconds,
    });
  }
}
