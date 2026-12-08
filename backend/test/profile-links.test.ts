import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { API, app, authed, closeAll, createUser, resetAll } from './helpers';
import { detectPlatform } from '../src/utils/links';

describe('profile links', () => {
  beforeAll(resetAll);
  afterAll(closeAll);

  it('requires a login to edit', async () => {
    expect((await request(app).put(`${API}/profiles/me/links`).send({ links: [] })).status).toBe(401);
    expect((await request(app).get(`${API}/profiles/me/links`)).status).toBe(401);
  });

  it('saves links in order, detects the platform from the hostname, and shows them on the public profile', async () => {
    const user = await createUser();
    const res = await authed(user.token).put('/profiles/me/links').send({
      links: [
        { label: 'IMDb', url: 'https://www.imdb.com/name/nm0000001/' },
        { label: 'Showreel', url: 'https://youtu.be/abc123' },
        { label: 'Stills', url: 'https://www.instagram.com/someone' },
        { label: 'Short', url: 'https://vimeo.com/123' },
        { label: 'Site', url: 'https://example.org/work' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.map((l: { platform: string }) => l.platform)).toEqual(['imdb', 'youtube', 'instagram', 'vimeo', 'website']);
    expect(res.body.data.map((l: { position: number }) => l.position)).toEqual([0, 1, 2, 3, 4]);

    const pub = await request(app).get(`${API}/profiles/${user.id}`);
    expect(pub.body.data.links).toHaveLength(5);
    expect(pub.body.data.links[0]).toMatchObject({ label: 'IMDb', platform: 'imdb' });
    expect((await authed(user.token).get('/profiles/me/links')).body.data).toHaveLength(5);
  });

  it('replaces the previous set and can clear it', async () => {
    const user = await createUser();
    await authed(user.token).put('/profiles/me/links').send({ links: [{ label: 'A', url: 'https://a.example.com/x' }, { label: 'B', url: 'https://b.example.com/y' }] });
    const next = await authed(user.token).put('/profiles/me/links').send({ links: [{ label: 'C', url: 'https://c.example.com/z' }] });
    expect(next.body.data.map((l: { label: string }) => l.label)).toEqual(['C']);
    const cleared = await authed(user.token).put('/profiles/me/links').send({ links: [] });
    expect(cleared.body.data).toEqual([]);
  });

  it('rejects http, javascript:, localhost, IP literals, credentials, and bad lengths', async () => {
    const user = await createUser();
    const bad = [
      'http://example.com/a',
      'javascript:alert(1)',
      'data:text/html;base64,AAAA',
      'https://localhost/a',
      'https://app.localhost/a',
      'https://127.0.0.1/a',
      'https://10.0.0.5/a',
      'https://[::1]/a',
      'https://intranet/a',
      'https://user:pass@example.com/a',
      'ftp://example.com/a',
      'not a url',
      'https://example.com/' + 'a'.repeat(500),
    ];
    for (const url of bad) {
      const res = await authed(user.token).put('/profiles/me/links').send({ links: [{ label: 'x', url }] });
      expect(res.status, url).toBe(400);
    }
    expect((await authed(user.token).put('/profiles/me/links').send({ links: [{ label: '', url: 'https://ok.example.com' }] })).status).toBe(400);
    expect((await authed(user.token).put('/profiles/me/links').send({ links: [{ label: 'x'.repeat(61), url: 'https://ok.example.com' }] })).status).toBe(400);
  });

  it('allows 8 links and rejects 9', async () => {
    const user = await createUser();
    const make = (n: number) => ({ links: Array.from({ length: n }, (_, i) => ({ label: `L${i}`, url: `https://site${i}.example.com/p` })) });
    expect((await authed(user.token).put('/profiles/me/links').send(make(8))).status).toBe(200);
    expect((await authed(user.token).put('/profiles/me/links').send(make(9))).status).toBe(400);
    expect((await authed(user.token).get('/profiles/me/links')).body.data).toHaveLength(8);
  });

  it('does not match look-alike hostnames as a known platform', () => {
    expect(detectPlatform('imdb.com.evil.example')).toBe('website');
    expect(detectPlatform('notyoutube.com')).toBe('website');
    expect(detectPlatform('m.youtube.com')).toBe('youtube');
    expect(detectPlatform('www.imdb.com')).toBe('imdb');
  });
});
