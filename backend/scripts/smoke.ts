/**
 * End-to-end smoke test against a RUNNING backend (real Postgres, Redis, object storage).
 *
 *   npm run smoke                      # BASE_URL from env, else http://localhost:$PORT (backend/.env)
 *   BASE_URL=http://localhost:4000 npm run smoke
 *
 * It registers fresh users (smoke-*@smoke.local), so it needs the sign-in limit
 * (10 per 15 minutes per IP) to have room for 7 registrations, and the general limit
 * (RATE_LIMIT_MAX_REQUESTS per window) to have room for about 50 requests. Exits 0 only if every step passes.
 */
import dotenv from 'dotenv';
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
    });
    expectStatus(r, 201, 'create crew call');
    return r.body.data.id as string;
  });

  await step('matches endpoint answers for the poster', async () => {
    const r = await call('GET', `/crew-calls/${callId}/matches`, poster.token);
    expectStatus(r, 200, 'matches');
    if (!Array.isArray(r.body.data)) throw new Error('matches is not a list');
    expectStatus(await call('GET', `/crew-calls/${callId}/matches`, applicant.token), 403, 'matches for non-poster');
  });

  const appId = await step('applicant applies', async () => {
    const r = await call('POST', `/crew-calls/${callId}/apply`, applicant.token, { day_rate: '10,000 INR' });
    expectStatus(r, 201, 'apply');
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
  console.log(`\nSmoke test passed (${stepNo} steps).`);
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
