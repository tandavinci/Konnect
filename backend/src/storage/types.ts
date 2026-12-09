export interface StoredObjectInfo {
  size: number;
  contentType: string | undefined;
  lastModified: Date | undefined;
}

export interface PresignedPost {
  url: string;
  fields: Record<string, string>;
}

export interface StorageProvider {
  /** Name of the bucket this provider writes to. */
  readonly bucket: string;
  /** Store an object and return its public URL (for the private bucket this URL is not readable). */
  put(key: string, body: Buffer, contentType: string): Promise<string>;
  /** Size and type of an object, or null when it does not exist. */
  head(key: string): Promise<StoredObjectInfo | null>;
  /** Stream a whole object (used to hand a checked upload to ffprobe and ffmpeg as a scratch file). */
  getStream(key: string): Promise<NodeJS.ReadableStream>;
  /** Read bytes start..end (inclusive) of an object. */
  getRange(key: string, start: number, end: number): Promise<Buffer>;
  /** Copy an object inside this bucket, or into `toBucket` on the same server. */
  copy(fromKey: string, toKey: string, toBucket?: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** List objects under a prefix (used by the pending-upload cleanup). */
  list(prefix: string): Promise<Array<{ key: string; lastModified: Date | undefined }>>;
  /** Browser-ready form POST that S3 enforces: exact key, content type and a size range. */
  presignPost(
    key: string,
    opts: { maxBytes: number; minBytes?: number; contentType: string; expiresSeconds?: number }
  ): Promise<PresignedPost>;
  /** Short-lived read URL for server-side tools such as ffprobe. */
  presignGet(key: string, ttlSeconds: number): Promise<string>;
}
