export interface StorageProvider {
  /** Store an object and return its public URL. */
  put(key: string, body: Buffer, contentType: string): Promise<string>;
}
