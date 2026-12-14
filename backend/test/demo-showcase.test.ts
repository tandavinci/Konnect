import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import demoRoutes from '../src/demo/routes';
import { errorHandler } from '../src/middleware/errorHandler';

// What a fresh `npm run demo` shows. Runs against the demo router only; no database needed.
const API = '/api/v1';
const app = express();
app.use(express.json());
app.use(API, demoRoutes);
app.use(errorHandler);

async function login(email: string): Promise<string> {
  const r = await request(app).post(`${API}/auth/login`).send({ email, password: 'demo123456' });
  expect(r.status).toBe(200);
  return r.body.data.access_token;
}
const get = (token: string, path: string) => request(app).get(API + path).set('Authorization', `Bearer ${token}`);

describe('demo showcase', () => {
  it('seeds verified, pending, rejected and unverified people', async () => {
    const states: Record<string, string> = {
      'studio@demo.com': 'verified', 'editor@demo.com': 'verified', 'sound@demo.com': 'verified',
      'colorist@demo.com': 'pending', 'designer@demo.com': 'rejected', 'gaffer@demo.com': 'none', 'director@demo.com': 'none',
    };
    for (const [email, status] of Object.entries(states)) {
      const r = await get(await login(email), '/verification/status');
      expect(r.body.data.status, email).toBe(status);
      expect(r.body.data.is_stub).toBe(true); // the UI labels this "Test mode"
    }
  });

  it('shows the interest picker on first login for two accounts, and themes for the rest', async () => {
    const director = (await get(await login('director@demo.com'), '/auth/me')).body.data;
    const actor = (await get(await login('actor@demo.com'), '/auth/me')).body.data;
    expect(director.settings.interests_completed_at).toBeNull();
    expect(actor.settings.interests_completed_at).toBeNull();
    expect((await get(await login('editor@demo.com'), '/auth/me')).body.data.settings).toMatchObject({ theme: 'light' });
    expect((await get(await login('studio@demo.com'), '/auth/me')).body.data.settings).toMatchObject({ theme: 'dark' });
  });

  it('ranks a For you feed with reasons, comments and three Sponsored cards in the right places', async () => {
    const token = await login('editor@demo.com');
    const page = (await get(token, '/feed?limit=50')).body.data;
    const items = page.items as { type: string; reason: { text: string }; data: any }[];
    const adAt = items.map((i, n) => (i.type === 'ad' ? n : -1)).filter((n) => n >= 0);
    expect(adAt.length).toBe(3);
    expect(adAt[0]).toBeGreaterThanOrEqual(5);
    expect(adAt[1] - adAt[0]).toBeGreaterThanOrEqual(9);
    expect(adAt[2] - adAt[1]).toBeGreaterThanOrEqual(9);
    expect(items.filter((i) => i.type === 'ad').every((i) => i.data.label === 'Sponsored')).toBe(true);
    expect(items.every((i) => i.reason.text.length > 0)).toBe(true);
    expect(items.some((i) => i.type === 'post' && i.data.comment_count > 0)).toBe(true);
  });

  it('fills the Following tab for a seeded account and leaves ads out of it', async () => {
    const token = await login('editor@demo.com');
    const items = (await get(token, '/feed?filter=following&limit=50')).body.data.items as { type: string }[];
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((i) => i.type === 'ad')).toBe(false);
  });

  it('serves three stills, a video with a poster, and links on a profile, from this server', async () => {
    const token = await login('director@demo.com');
    const dop = (await get(token, '/auth/me')).body.data && (await request(app).post(`${API}/auth/login`).send({ email: 'dop@demo.com', password: 'demo123456' })).body.data.user.id;
    const profile = (await get(token, `/profiles/${dop}`)).body.data;
    expect(profile.media.map((m: any) => m.slot)).toEqual([1, 2, 3, 4]);
    expect(profile.links.map((l: any) => l.platform)).toEqual(['imdb', 'youtube', 'instagram']);
    for (const m of profile.media) {
      for (const url of [m.url, m.poster_url, m.thumb_url].filter(Boolean) as string[]) {
        expect(url, 'no remote hotlinks').toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/v1\/demo-assets\//);
      }
    }
    const still = await request(app).get(new URL(profile.media[0].url).pathname + new URL(profile.media[0].url).search);
    expect(still.status).toBe(200);
    expect(still.headers['content-type']).toContain('image/svg+xml');
    expect(still.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const video = await request(app).get('/api/v1/demo-assets/video/showreel-sample.mp4');
    expect(video.status).toBe(200);
    expect(video.headers['content-type']).toContain('video/mp4');
  });

  it('seeds Make with channels, tasks, a call sheet and a scheduled call with a working .ics', async () => {
    const token = await login('studio@demo.com');
    const teamId = (await get(token, '/teams')).body.data[0].id;
    const base = `/make/teams/${teamId}`;
    expect((await get(token, `${base}/channels`)).body.data.length).toBeGreaterThanOrEqual(2);
    expect((await get(token, `${base}/tasks`)).body.data.length).toBeGreaterThan(0);
    expect((await get(token, `${base}/call-sheets`)).body.data.length).toBeGreaterThan(0);
    const calls = (await get(token, `${base}/calls?upcoming=true`)).body.data;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0].join_url).toMatch(/^https:\/\//);
    expect(calls[0].google_add_url).toContain('calendar.google.com');
    const ics = await get(token, `${base}/calls/${calls[0].id}/ics`);
    expect(ics.status).toBe(200);
    expect(ics.text).toContain('BEGIN:VCALENDAR');
  });

  it('seeds crew calls with briefs, screening questions and an application with answers', async () => {
    const token = await login('studio@demo.com');
    const list = (await get(token, '/crew-calls')).body.data.data as any[];
    const withBrief = list.filter((c) => c.project_type && c.screening_questions.length > 0);
    expect(withBrief.length).toBe(2);
    const ad = list.find((c) => c.id === 'cc-1111');
    expect(ad).toMatchObject({ project_type: 'Commercial', shift_hours: 12 });
    expect(ad.production_gear.length).toBeGreaterThan(0);
    expect(ad.required_equipment.length).toBeGreaterThan(0);
    // The call's poster sees the seeded answers; the brief upload says plainly it cannot receive a file here.
    const poster = await login('studio@demo.com');
    const apps = (await get(poster, '/crew-calls/cc-1111/applications')).body.data as any[];
    expect(apps[0].answers.length).toBe(2);
    const init = await request(app).post(`${API}/crew-calls/cc-1111/brief/init`).set('Authorization', `Bearer ${poster}`)
      .send({ name: 'lookbook.pdf', mime: 'application/pdf', bytes: 1000 });
    expect(init.status).toBe(201);
  });
  it('applies the preview boost only when the demo flag is sent, and says so', async () => {
    const token = await login('editor@demo.com');
    const plain = (await get(token, '/feed?limit=50')).body.data.items as { type: string; reason: { text: string } }[];
    const boosted = (await get(token, '/feed?limit=50&preview_boost=1')).body.data.items as { type: string; reason: { text: string } }[];
    expect(plain.some((i) => i.reason.text.includes('Preview'))).toBe(false);
    expect(boosted.some((i) => i.type === 'post' && i.reason.text.includes('Preview: boosted'))).toBe(true);
  });

  it('toggles activity consent', async () => {
    const token = await login('sound@demo.com');
    const on = await request(app).put(`${API}/settings`).set('Authorization', `Bearer ${token}`).send({ tracking_consent: true });
    expect(on.body.data.tracking_consent).toBe(true);
    const off = await request(app).put(`${API}/settings`).set('Authorization', `Bearer ${token}`).send({ tracking_consent: false });
    expect(off.body.data.tracking_consent).toBe(false);
  });
});
