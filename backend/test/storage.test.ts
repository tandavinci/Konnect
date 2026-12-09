import { describe, it, expect } from 'vitest';
import './env';
import { S3StorageProvider } from '../src/storage/s3';

function fakeClient() {
  const sent: any[] = [];
  const objects = new Map<string, Buffer>();
  return {
    sent,
    objects,
    client: {
      async send(cmd: any) {
        const name = cmd.constructor.name;
        sent.push({ name, input: cmd.input });
        const { Key } = cmd.input;
        if (name === 'PutObjectCommand') {
          objects.set(Key, cmd.input.Body);
          return {};
        }
        if (name === 'HeadObjectCommand') {
          const o = objects.get(Key);
          if (!o) throw Object.assign(new Error('nope'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
          return { ContentLength: o.length, ContentType: 'video/mp4' };
        }
        if (name === 'GetObjectCommand' && !cmd.input.Range) {
          const { Readable } = await import('stream');
          return { Body: Readable.from([objects.get(Key)!]) };
        }
        if (name === 'GetObjectCommand') {
          const o = objects.get(Key)!;
          const [s, e] = String(cmd.input.Range).replace('bytes=', '').split('-').map(Number);
          return { Body: { transformToByteArray: async () => new Uint8Array(o.subarray(s, e + 1)) } };
        }
        if (name === 'CopyObjectCommand') {
          const src = decodeURIComponent(cmd.input.CopySource.split('/').slice(1).join('/'));
          objects.set(Key, objects.get(src)!);
          return {};
        }
        if (name === 'DeleteObjectCommand') {
          objects.delete(Key);
          return {};
        }
        if (name === 'ListObjectsV2Command') {
          return {
            Contents: [...objects.keys()].filter((k) => k.startsWith(cmd.input.Prefix)).map((k) => ({ Key: k })),
            IsTruncated: false,
          };
        }
        throw new Error(`unexpected ${name}`);
      },
    },
  };
}

const settings = {
  bucket: 'b1',
  region: 'us-east-1',
  endpoint: 'http://minio.test:9000',
  accessKeyId: 'AKIATEST',
  secretAccessKey: 'secret',
  publicBaseUrl: 'http://minio.test:9000/b1/',
};

describe('S3StorageProvider with a fake client', () => {
  it('puts, heads, reads a range, copies across buckets, lists and deletes', async () => {
    const f = fakeClient();
    const s = new S3StorageProvider(settings, f.client as any);
    const url = await s.put('a/b.mp4', Buffer.from('0123456789'), 'video/mp4');
    expect(url).toBe('http://minio.test:9000/b1/a/b.mp4');
    expect(await s.head('a/b.mp4')).toMatchObject({ size: 10, contentType: 'video/mp4' });
    expect(await s.head('missing')).toBeNull();
    expect((await s.getRange('a/b.mp4', 2, 5)).toString()).toBe('2345');
    const chunks: Buffer[] = [];
    for await (const c of (await s.getStream('a/b.mp4')) as AsyncIterable<Buffer>) chunks.push(Buffer.from(c));
    expect(Buffer.concat(chunks).toString()).toBe('0123456789');
    await s.copy('a/b.mp4', 'c d/e.mp4', 'other-bucket');
    const copy = f.sent.find((x) => x.name === 'CopyObjectCommand').input;
    expect(copy.Bucket).toBe('other-bucket');
    expect(copy.CopySource).toBe('b1/a/b.mp4');
    expect((await s.list('a/')).map((x) => x.key)).toEqual(['a/b.mp4']);
    await s.delete('a/b.mp4');
    expect(await s.head('a/b.mp4')).toBeNull();
  });

  it('rethrows non-404 errors from head', async () => {
    const s = new S3StorageProvider(settings, {
      send: async () => {
        throw Object.assign(new Error('boom'), { name: 'InternalError', $metadata: { httpStatusCode: 500 } });
      },
    } as any);
    await expect(s.head('x')).rejects.toThrow('boom');
  });

  it('presigns a POST with a size range and a pinned content type, and a GET', async () => {
    const real = new S3StorageProvider(settings);
    const post = await real.presignPost('profile-media/u/pending/x.mp4', {
      maxBytes: 40 * 1024 * 1024,
      contentType: 'video/mp4',
    });
    expect(post.url).toContain('minio.test');
    expect(post.fields.key).toBe('profile-media/u/pending/x.mp4');
    const policy = JSON.parse(Buffer.from(post.fields.Policy, 'base64').toString('utf8'));
    expect(policy.conditions).toContainEqual(['content-length-range', 1, 40 * 1024 * 1024]);
    expect(policy.conditions).toContainEqual(['eq', '$Content-Type', 'video/mp4']);
    const get = await real.presignGet('k.mp4', 60);
    expect(get).toContain('X-Amz-Signature=');
    expect(get).toContain('X-Amz-Expires=60');
  });
});
