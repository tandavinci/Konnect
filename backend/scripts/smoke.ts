/**
 * End-to-end smoke test against a RUNNING backend (real Postgres, Redis, object storage).
 *
 *   npm run smoke                      # BASE_URL from env, else http://localhost:$PORT (backend/.env)
 *   BASE_URL=http://localhost:4000 npm run smoke
 *
 * It registers fresh users (smoke-*@smoke.local), so it needs the sign-in limit
 * (10 per 15 minutes per IP) to have room for 7 registrations, and the general limit
 * (RATE_LIMIT_MAX_REQUESTS per window) to have room for about 110 requests, so start the API with
 * RATE_LIMIT_MAX_REQUESTS above the default 100 (CI uses 1000). Exits 0 only if every step passes.
 */
import dotenv from 'dotenv';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ffmpegPath } from '../src/media/ffmpeg';
dotenv.config();

const BASE_URL = (process.env.BASE_URL || `http://localhost:${process.env.PORT || '4000'}`).replace(/\/$/, '');
const API = `${BASE_URL}/api/v1`;
const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

interface Reply {
  status: number;
  body: any;
}

async function call(method: string, path: string, token?: string, body?: unknown): Promise<Reply> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed };
}

let stepNo = 0;
async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  stepNo += 1;
  try {
    const out = await fn();
    console.log(`  ok   ${String(stepNo).padStart(2)}. ${name}`);
    return out;
  } catch (err: any) {
    console.error(`  FAIL ${String(stepNo).padStart(2)}. ${name}\n       ${err.message}`);
    if (/429|RATE_LIMIT/.test(err.message)) {
      console.error(
        '       Rate limit hit (sign-in: rl:auth:*, or general: rl:global:*). Wait 15 minutes, or clear those keys in Redis, then rerun.',
      );
    }
    process.exit(1);
  }
}

function expectStatus(r: Reply, expected: number, label: string): void {
  if (r.status !== expected) {
    throw new Error(`${label}: expected HTTP ${expected}, got ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  }
}

async function register(label: string): Promise<{ id: string; token: string; email: string }> {
  const email = `smoke-${run}-${label}@smoke.local`;
  const r = await call('POST', '/auth/register', undefined, {
    email,
    password: 'smoke-pass-123',
    full_name: `Smoke ${label}`,
  });
  expectStatus(r, 201, `register ${label}`);
  return { id: r.body.data.user.id, token: r.body.data.access_token, email };
}

// 1x1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

async function main() {
  console.log(`Smoke test against ${BASE_URL}`);

  await step('health: db and redis up', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    const body: any = await res.json();
    if (res.status !== 200 || body.db !== 'up' || body.redis !== 'up' || body.demo_mode) {
      throw new Error(`unhealthy: ${JSON.stringify(body)}`);
    }
  });

  const poster = await step('register the poster', () => register('poster'));
  const applicant = await step('register the applicant', () => register('applicant'));

  const crafts = await step('load crafts', async () => {
    const r = await call('GET', '/crafts');
    expectStatus(r, 200, 'crafts');
    return r.body.data.crafts as { id: number }[];
  });
  const craftId = crafts[0].id;

  await step('login works for the poster', async () => {
    const r = await call('POST', '/auth/login', undefined, { email: poster.email, password: 'smoke-pass-123' });
    expectStatus(r, 200, 'login');
    poster.token = r.body.data.access_token;
  });

  await step('job post is blocked with 0 Raves (403)', async () => {
    const r = await call('POST', '/jobs', poster.token, {
      title: 'Smoke test: gaffer needed',
      description: 'Created by the smoke script to check the Shield Check.',
      target_craft_id: craftId,
    });
    expectStatus(r, 403, 'job before raves');
    if (r.body.error?.code !== 'INSUFFICIENT_RAVES') throw new Error(`wrong code ${r.body.error?.code}`);
  });

  await step('5 other users give the poster a Rave each', async () => {
    for (let i = 1; i <= 5; i++) {
      const giver = await register(`giver${i}`);
      expectStatus(await call('POST', `/raves/${poster.id}`, giver.token, {}), 201, `rave ${i}`);
    }
  });

  await step('same token now posts a job (201)', async () => {
    const r = await call('POST', '/jobs', poster.token, {
      title: 'Smoke test: gaffer needed',
      description: 'Created by the smoke script to check the Shield Check.',
      target_craft_id: craftId,
    });
    expectStatus(r, 201, 'job after raves');
  });

  const start = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
  const end = new Date(Date.now() + 12 * 864e5).toISOString().slice(0, 10);
  const callId = await step('create a crew call', async () => {
    const r = await call('POST', '/crew-calls', poster.token, {
      title: 'Smoke test shoot',
      target_craft_id: craftId,
      start_date: start,
      end_date: end,
      latitude: 19.076,
      longitude: 72.8777,
      radius_km: 30,
      project_type: 'Commercial',
      shift_hours: 12,
      overtime_policy: '1.5x after 12 hours',
      perks: ['food', 'travel'],
      production_gear: ['Grip truck'],
      screening_questions: [{ text: 'Do you own the kit?' }, { text: 'Can you start on 24h notice?' }],
    });
    expectStatus(r, 201, 'create crew call');
    if (r.body.data.screening_questions?.length !== 2 || r.body.data.shift_hours !== 12) throw new Error('brief fields did not come back');
    return r.body.data.id as string;
  });

  await step('matches endpoint answers for the poster', async () => {
    const r = await call('GET', `/crew-calls/${callId}/matches`, poster.token);
    expectStatus(r, 200, 'matches');
    if (!Array.isArray(r.body.data)) throw new Error('matches is not a list');
    expectStatus(await call('GET', `/crew-calls/${callId}/matches`, applicant.token), 403, 'matches for non-poster');
  });

  await step('brief attachment: a PDF uploads and reads back, a fake PDF is refused', async () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    const send = async (bytes: Buffer, name: string) => {
      const init = await call('POST', `/crew-calls/${callId}/brief/init`, poster.token, { name, mime: 'application/pdf', bytes: bytes.length });
      expectStatus(init, 201, 'brief init');
      const form = new FormData();
      for (const [k, v] of Object.entries(init.body.data.upload.fields as Record<string, string>)) form.append(k, v);
      form.append('file', new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), 'f');
      const up = await fetch(init.body.data.upload.url, { method: 'POST', body: form });
      if (up.status >= 300) throw new Error(`brief upload: HTTP ${up.status}`);
      return call('POST', `/crew-calls/${callId}/brief/complete`, poster.token, { key: init.body.data.key, name, mime: 'application/pdf' });
    };
    expectStatus(await send(Buffer.from('plain text, not a pdf'), 'fake.pdf'), 400, 'fake pdf');
    const ok = await send(pdf, 'lookbook.pdf');
    expectStatus(ok, 201, 'brief complete');
    const url = await call('GET', `/crew-calls/${callId}/brief/url`, applicant.token);
    expectStatus(url, 200, 'brief url');
    const got = await fetch(url.body.data.url);
    if (got.status !== 200) throw new Error(`brief not served: HTTP ${got.status}`);
  });
  await step('apply is refused until every screening question is answered', async () => {
    const r = await call('POST', `/crew-calls/${callId}/apply`, applicant.token, { day_rate: '10,000 INR' });
    expectStatus(r, 400, 'apply without answers');
  });
  const appId = await step('applicant applies with answers', async () => {
    const r = await call('POST', `/crew-calls/${callId}/apply`, applicant.token, {
      day_rate: '10,000 INR',
      answers: [{ question_id: 'q1', answer: 'Yes' }, { question_id: 'q2', answer: 'Yes' }],
    });
    expectStatus(r, 201, 'apply');
    if (r.body.data.answers?.length !== 2) throw new Error('answers were not stored');
    return r.body.data.id as string;
  });

  await step('poster accepts the application', async () => {
    const r = await call('PATCH', `/crew-calls/applications/${appId}`, poster.token, { accept: true });
    expectStatus(r, 200, 'accept');
  });

  const teamId = await step('poster forms a team from the call', async () => {
    const r = await call('POST', '/teams/from-crew-call', poster.token, { crew_call_id: callId });
    expectStatus(r, 201, 'form team');
    return r.body.data.id as string;
  });

  await step('applicant posts a team message', async () => {
    expectStatus(await call('POST', `/teams/${teamId}/messages`, applicant.token, { message_text: 'On my way' }), 201, 'team message');
    const list = await call('GET', `/teams/${teamId}/messages`, poster.token);
    expectStatus(list, 200, 'read messages');
    if (!list.body.data.some((m: any) => m.message_text === 'On my way')) throw new Error('message not in the team thread');
  });

  await step('applicant has ACCEPTED and TEAM_FORMED notifications', async () => {
    // Notifications are written right after the request returns; give them a moment.
    for (let attempt = 0; attempt < 20; attempt++) {
      const r = await call('GET', '/notifications', applicant.token);
      expectStatus(r, 200, 'notifications');
      const types = new Set((r.body.data.data as { type: string }[]).map((n) => n.type));
      if (types.has('CREW_CALL_ACCEPTED') && types.has('TEAM_FORMED')) return;
      await new Promise((res) => setTimeout(res, 250));
    }
    throw new Error('expected CREW_CALL_ACCEPTED and TEAM_FORMED notifications');
  });

  await step('push token registers', async () => {
    const r = await call('POST', '/notifications/token', applicant.token, {
      token: `ExponentPushToken[smoke${run}]`,
      platform: 'android',
    });
    expectStatus(r, 200, 'register push token');
  });

  await step('headshot upload lands in object storage and is served', async () => {
    const form = new FormData();
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'smoke.png');
    const res = await fetch(`${API}/upload/headshot`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${applicant.token}` },
      body: form,
    });
    const body: any = await res.json();
    if (res.status !== 200) throw new Error(`upload: HTTP ${res.status} ${JSON.stringify(body)}`);
    const served = await fetch(body.data.url);
    if (served.status !== 200 || served.headers.get('content-type') !== 'image/png') {
      throw new Error(`stored file not served as image/png: HTTP ${served.status} ${served.headers.get('content-type')}`);
    }
  });

  // ----- Social core: interests, identity (test mode), follows, posts, comments, feed, profile links -----
  const interestIds = await step('interests: list, then applicant picks 3', async () => {
    const list = await call('GET', '/interests');
    expectStatus(list, 200, 'list interests');
    const all = list.body.data as { id: number; kind: string }[];
    if (all.filter((i) => i.kind === 'craft').length !== 24) throw new Error('expected 24 craft interests');
    const picks = all.slice(0, 3).map((i) => i.id);
    const put = await call('PUT', '/interests/me', applicant.token, { interest_ids: picks });
    expectStatus(put, 200, 'pick interests');
    if (!put.body.data.settings.interests_completed_at) throw new Error('picker not marked complete');
    return picks;
  });
  await step('verification (test mode): unverified follow is blocked, then both users verify', async () => {
    expectStatus(await call('POST', `/follows/${poster.id}`, applicant.token), 403, 'follow before verifying');
    for (const u of [poster, applicant]) {
      const started = await call('POST', '/verification/start', u.token, { consent: true });
      expectStatus(started, 201, 'start verification');
      if (!started.body.data.is_stub) throw new Error('smoke needs IDENTITY_PROVIDER=stub (test mode)');
      const done = await call('POST', '/verification/stub/complete', u.token, {});
      expectStatus(done, 200, 'complete test verification');
      if (!done.body.data.verified) throw new Error('not verified after completion');
    }
    const me = await call('GET', '/auth/me', applicant.token);
    if (me.body.data.verified !== true) throw new Error('/auth/me does not show verified');
  });
  await step('applicant follows the poster and the count shows on the profile', async () => {
    expectStatus(await call('POST', `/follows/${poster.id}`, applicant.token), 200, 'follow');
    const profile = await call('GET', `/profiles/${poster.id}`);
    if (profile.body.data.follower_count !== 1) throw new Error(`follower_count ${profile.body.data.follower_count}`);
  });
  const postId = await step('poster publishes a post tagged with the applicant\'s interests', async () => {
    const r = await call('POST', '/posts', poster.token, { body: 'Smoke test post: night exterior setup.', interest_ids: interestIds });
    expectStatus(r, 201, 'create post');
    return r.body.data.id as string;
  });
  await step('applicant comments on the post and the poster sees the comment', async () => {
    expectStatus(await call('POST', `/posts/${postId}/comments`, applicant.token, { body: 'Nice setup.' }), 201, 'comment');
    const list = await call('GET', `/posts/${postId}/comments`, poster.token);
    expectStatus(list, 200, 'list comments');
    if (list.body.data.pagination.total !== 1) throw new Error('comment missing');
  });
  await step('feed: applicant reads the ranked feed and sees the post with a reason', async () => {
    const r = await call('GET', '/feed?limit=20', applicant.token);
    expectStatus(r, 200, 'feed');
    const hit = (r.body.data.items as { id: string; reason: { code: string } }[]).find((i) => i.id === postId);
    if (!hit) throw new Error('post not in the feed');
    if (!hit.reason?.code) throw new Error('feed item has no reason');
    if (!('cursor' in r.body.data)) throw new Error('feed has no cursor field');
  });
  await step('profile links: save, then read on the public profile', async () => {
    expectStatus(await call('PUT', '/profiles/me/links', poster.token, { links: [{ label: 'Showreel', url: 'https://vimeo.com/123' }] }), 200, 'save links');
    const profile = await call('GET', `/profiles/${poster.id}`);
    if (profile.body.data.links?.[0]?.platform !== 'vimeo') throw new Error('link not on profile');
    expectStatus(await call('PUT', '/profiles/me/links', poster.token, { links: [{ label: 'x', url: 'javascript:alert(1)' }] }), 400, 'bad link');
  });
  // ----- Profile media, activity events, ads -----
  await step('profile media: a still uploads, is converted to WebP and appears on the profile', async () => {
    const form = new FormData();
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'still.png');
    const res = await fetch(`${API}/profile-media/stills/1`, { method: 'POST', headers: { Authorization: `Bearer ${poster.token}` }, body: form });
    const body: any = await res.json();
    if (res.status !== 201) throw new Error(`still upload: HTTP ${res.status} ${JSON.stringify(body)}`);
    const served = await fetch(body.data.url);
    if (served.status !== 200 || served.headers.get('content-type') !== 'image/webp') throw new Error(`still not served as image/webp: ${served.status}`);
    const profile = await call('GET', `/profiles/${poster.id}`);
    if (!profile.body.data.media?.some((m: { slot: number }) => m.slot === 1)) throw new Error('still missing from profile media');
    expectStatus(await call('POST', '/profile-media/stills/5', poster.token), 400, 'slot 5');
  });
  await step('profile media: a 3 second H.264 clip goes init, direct upload, complete, and gets a poster', async () => {
    const clip = path.join(os.tmpdir(), `konnect-smoke-${run}.mp4`);
    const made = spawnSync(ffmpegPath(), ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=5', '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip], { encoding: 'utf-8' });
    if (made.status !== 0) throw new Error(`could not generate a clip: ${made.stderr}`);
    const bytes = fs.readFileSync(clip);
    fs.unlinkSync(clip);
    const init = await call('POST', '/profile-media/video/init', poster.token, { mime: 'video/mp4', bytes: bytes.length });
    expectStatus(init, 201, 'video init');
    const form = new FormData();
    for (const [k, v] of Object.entries(init.body.data.upload.fields as Record<string, string>)) form.append(k, v);
    form.append('file', new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }), 'clip.mp4');
    const put = await fetch(init.body.data.upload.url, { method: 'POST', body: form });
    if (put.status >= 300) throw new Error(`direct upload: HTTP ${put.status}`);
    const done = await call('POST', '/profile-media/video/complete', poster.token, { key: init.body.data.key });
    expectStatus(done, 201, 'video complete');
    if (done.body.data.slot !== 4 || !done.body.data.poster_url) throw new Error('video slot or poster missing');
    const poster1 = await fetch(done.body.data.poster_url);
    if (poster1.status !== 200) throw new Error(`poster not served: ${poster1.status}`);
  });
  await step('events: consent off drops impressions, consent on keeps them, ad link has a Sponsored label', async () => {
    const uuid = () => require('crypto').randomUUID() as string;
    const off = await call('POST', '/events', applicant.token, { events: [
      { id: uuid(), type: 'react', target_type: 'post', target_id: postId },
      { id: uuid(), type: 'impression', target_type: 'post', target_id: postId },
    ] });
    expectStatus(off, 200, 'events with consent off');
    if (off.body.data.accepted !== 1 || off.body.data.dropped !== 1) throw new Error(`consent off: ${JSON.stringify(off.body.data)}`);
    expectStatus(await call('PUT', '/settings', applicant.token, { tracking_consent: true }), 200, 'consent on');
    const on = await call('POST', '/events', applicant.token, { events: [{ id: uuid(), type: 'impression', target_type: 'post', target_id: postId }] });
    if (on.body.data.accepted !== 1) throw new Error(`consent on: ${JSON.stringify(on.body.data)}`);
    expectStatus(await call('PUT', '/settings', applicant.token, { tracking_consent: false }), 200, 'consent off again');
    expectStatus(await call('POST', '/settings/activity/reset', applicant.token), 200, 'reset recommendations');
    const feed = await call('GET', '/feed?limit=50', applicant.token);
    const items = feed.body.data.items as { type: string; data: { label?: string } }[];
    items.forEach((it, i) => {
      if (it.type !== 'ad') return;
      if (i < 5) throw new Error(`ad at position ${i + 1}`);
      if (it.data.label !== 'Sponsored') throw new Error('ad without the Sponsored label');
    });
  });

  await step('make: channels, task, shoot day, call sheet publish, private file, scheduled call and .ics', async () => {
    const base = `/make/teams/${teamId}`;
    const channels = await call('GET', `${base}/channels`, applicant.token);
    expectStatus(channels, 200, 'channels');
    const general = (channels.body.data as { id: string; kind: string }[]).find((c) => c.kind === 'general');
    if (!general) throw new Error('no #general channel');
    expectStatus(await call('POST', `${base}/messages`, applicant.token, { message_text: 'Lens list is up', channel_id: general.id }), 201, 'channel message');
    const outsider = await register('outsider');
    expectStatus(await call('GET', `${base}/tasks`, outsider.token), 403, 'non-member tasks');
    const task = await call('POST', `${base}/tasks`, applicant.token, { title: 'Book the lens kit', assignee_id: poster.id });
    expectStatus(task, 201, 'create task');
    expectStatus(await call('PATCH', `${base}/tasks/${task.body.data.id}`, poster.token, { status: 'done' }), 200, 'finish task');
    const dayRes = await call('POST', `${base}/shoot-days`, poster.token, {
      shoot_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10), title: 'Day 1', call_time: '06:30',
    });
    expectStatus(dayRes, 201, 'shoot day');
    const sheet = await call('PUT', `${base}/shoot-days/${dayRes.body.data.id}/call-sheet`, poster.token, { general_call_time: '06:30', entries: [{ display_name: 'Crew', role: 'DoP' }] });
    expectStatus(sheet, 200, 'save call sheet');
    expectStatus(await call('POST', `${base}/call-sheets/${sheet.body.data.id}/publish`, applicant.token), 403, 'member publish');
    expectStatus(await call('POST', `${base}/call-sheets/${sheet.body.data.id}/publish`, poster.token), 200, 'publish');
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    const init = await call('POST', `${base}/files/init`, applicant.token, { name: 'lookbook.pdf', mime: 'application/pdf', bytes: pdf.length });
    expectStatus(init, 201, 'file init');
    const form = new FormData();
    for (const [k, v] of Object.entries(init.body.data.upload.fields as Record<string, string>)) form.append(k, v);
    form.append('file', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'lookbook.pdf');
    const put = await fetch(init.body.data.upload.url, { method: 'POST', body: form });
    if (put.status >= 300) throw new Error(`direct upload: HTTP ${put.status}`);
    expectStatus(await call('POST', `${base}/files/complete`, applicant.token, { file_id: init.body.data.file_id }), 201, 'file complete');
    const signed = await call('GET', `${base}/files/${init.body.data.file_id}/url`, poster.token);
    expectStatus(signed, 200, 'file url');
    if ((await fetch(signed.body.data.url)).status !== 200) throw new Error('signed file URL did not serve the file');
    expectStatus(await call('GET', `${base}/files/${init.body.data.file_id}/url`, outsider.token), 403, 'non-member file url');
    const callRes = await call('POST', `${base}/calls`, poster.token, {
      title: 'Recce call', starts_at: new Date(Date.now() + 86400000).toISOString(), duration_min: 45, join_url: 'https://meet.google.com/abc-defg-hij',
    });
    expectStatus(callRes, 201, 'schedule call');
    if (callRes.body.data.provider !== 'google_meet') throw new Error(`provider ${callRes.body.data.provider}`);
    expectStatus(await call('POST', `${base}/calls`, poster.token, { title: 'x', starts_at: new Date().toISOString(), duration_min: 30, join_url: 'http://zoom.us/j/1' }), 400, 'http link refused');
    const ics = await call('GET', `${base}/calls/${callRes.body.data.id}/ics`, applicant.token);
    expectStatus(ics, 200, 'ics');
    if (typeof ics.body !== 'string' || !ics.body.includes('BEGIN:VCALENDAR') || !ics.body.includes('BEGIN:VEVENT')) throw new Error('ics is not a calendar');
    const link = await call('POST', `${base}/calls/${callRes.body.data.id}/ics-link`, applicant.token);
    expectStatus(link, 200, 'ics link');
    const viaLink = await fetch(link.body.data.url);
    if (viaLink.status !== 200 || !(await viaLink.text()).includes('BEGIN:VCALENDAR')) throw new Error('signed .ics link did not work');
  });

  await step('workspaces: six channels, read-only announcements, /callsheet card, ack, /gear and /wrap', async () => {
    const base = `/make/teams/${teamId}`;
    const list = await call('GET', `${base}/channels`, applicant.token);
    expectStatus(list, 200, 'channels');
    const bySlug = Object.fromEntries((list.body.data as { id: string; slug: string }[]).map((c) => [c.slug, c.id]));
    if (Object.keys(bySlug).length !== 6) throw new Error(`expected 6 channels, got ${Object.keys(bySlug).length}`);
    const send = (token: string, slug: string, text: string) =>
      call('POST', `/teams/${teamId}/messages`, token, { message_text: text, channel_id: bySlug[slug] });
    expectStatus(await send(applicant.token, 'announcements', 'hello?'), 403, 'crew in read-only channel');
    const card = await send(poster.token, 'call-sheets-and-locations', '/callsheet 06:30 Film City Gate 2 @19.1663,72.8526');
    expectStatus(card, 201, 'callsheet card');
    expectStatus(await send(applicant.token, 'call-sheets-and-locations', '/callsheet 07:00 Elsewhere'), 403, 'crew /callsheet');
    const ack = await call('POST', `/teams/${teamId}/messages/${card.body.data.id}/ack`, applicant.token);
    expectStatus(ack, 200, 'ack');
    expectStatus(await call('POST', `/teams/${teamId}/messages/${card.body.data.id}/ack`, applicant.token), 200, 'ack again');
    const outsider = await register('wsoutsider');
    expectStatus(await call('POST', `/teams/${teamId}/messages/${card.body.data.id}/ack`, outsider.token), 403, 'non-member ack');
    expectStatus(await send(applicant.token, 'camera-and-lighting', '/gear a 4x4 floppy'), 201, 'gear alert');
    expectStatus(await send(poster.token, 'general', '/wrap'), 201, 'wrap');
  });
  await step('packages: publish a tier, filter nearby by tier and rate, invite', async () => {
    const pkg = await call('POST', '/packages', applicant.token, { title: 'Crew + core kit', tier_type: 'crew_core_kit', day_rate: 30000, shift_hours: 12, gear_included: ['Sony FX6'] });
    expectStatus(pkg, 201, 'create package');
    expectStatus(await call('POST', '/packages', applicant.token, { title: 'Again', tier_type: 'crew_core_kit', day_rate: 1 }), 409, 'duplicate tier');
    expectStatus(await call('PUT', '/location/live', applicant.token, { latitude: 19.0760, longitude: 72.8777 }), 200, 'live location');
    const near = '/location/nearby?latitude=19.076&longitude=72.8777&radius_km=25';
    const hit = await call('GET', `${near}&package_tier=crew_core_kit&max_day_rate=40000`, poster.token);
    expectStatus(hit, 200, 'nearby with package filter');
    if (!(hit.body.data.data as { id: string }[]).some((u) => u.id === applicant.id)) throw new Error('packaged crew missing from nearby');
    const miss = await call('GET', `${near}&package_tier=full_turnkey`, poster.token);
    if ((miss.body.data.data as { id: string }[]).some((u) => u.id === applicant.id)) throw new Error('tier filter did not exclude');
    expectStatus(await call('GET', `${near}&package_tier=nope`, poster.token), 400, 'bad tier');
    expectStatus(await call('POST', `/packages/${pkg.body.data.id}/invite`, poster.token, { message: 'Two days' }), 201, 'invite');
    expectStatus(await call('DELETE', `/packages/${pkg.body.data.id}`, applicant.token), 200, 'delete package');
  });
  await step('verified shoot rave and emergency dispatch', async () => {
    const raves = await call('GET', `/raves/user/${poster.id}`, applicant.token);
    expectStatus(raves, 200, 'rave list');
    const rows = (raves.body.data.data ?? raves.body.data) as { verified_shoot?: boolean }[];
    if (rows.length > 0 && typeof rows[0].verified_shoot !== 'boolean') throw new Error('rave rows carry no verified_shoot flag');
    const on = await call('PUT', '/crew-calls/profile/availability/today', applicant.token, { available: true });
    expectStatus(on, 200, 'available today on');
    if (on.body.data.available_today !== true) throw new Error('available_today not true');
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    const urgent = await call('POST', '/crew-calls', poster.token, {
      title: 'Smoke emergency', target_craft_id: craftId, start_date: today, end_date: tomorrow,
      latitude: 19.076, longitude: 72.8777, urgency: 'urgent',
    });
    expectStatus(urgent, 201, 'urgent call');
    const dispatched = await call('POST', `/crew-calls/${urgent.body.data.id}/dispatch`, poster.token, {});
    expectStatus(dispatched, 200, 'dispatch');
    if (dispatched.body.data.radius_km !== 25 || typeof dispatched.body.data.notified !== 'number') throw new Error('dispatch answer has the wrong shape');
    expectStatus(await call('POST', `/crew-calls/${urgent.body.data.id}/dispatch`, applicant.token, {}), 403, 'dispatch by non-poster');
    expectStatus(await call('POST', `/crew-calls/${callId}/dispatch`, poster.token, {}), 400, 'dispatch of a normal call');
    expectStatus(await call('PUT', '/crew-calls/profile/availability/today', applicant.token, { available: false }), 200, 'available today off');
  });  console.log(`\nSmoke test passed (${stepNo} steps).`);
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
