/**
 * Load check for the feed generators, run against a SCRATCH database (konnect_load), never the dev or test database.
 *
 *   npm run seed-load            # 10k users, 100k posts, 2k crew calls; prints EXPLAIN ANALYZE per generator and p95
 *   SEED_LOAD_USERS=2000 SEED_LOAD_POSTS=20000 npm run seed-load   # smaller run
 *
 * It derives the connection from backend/.env, swaps the database name for konnect_load and Redis db for 2,
 * creates and migrates that database, fills it with generated rows, then times snapshot builds and pages.
 * The numbers are measurements from this machine, not guarantees.
 */
import dotenv from 'dotenv';
import { spawnSync } from 'child_process';
import path from 'path';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../.env') });
for (const name of ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET']) {
  if (!process.env[name]) throw new Error(`seed-load needs ${name} in backend/.env or the environment.`);
}
const SCRATCH = 'konnect_load';
const dbUrl = new URL(process.env.DATABASE_URL!);
const adminUrl = new URL(dbUrl.toString());
adminUrl.pathname = '/postgres';
dbUrl.pathname = `/${SCRATCH}`;
process.env.DATABASE_URL = dbUrl.toString();
const redisUrl = new URL(process.env.REDIS_URL!);
redisUrl.pathname = '/2';
process.env.REDIS_URL = redisUrl.toString();
process.env.NODE_ENV = 'test'; // keeps the per-query log quiet
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:3000';

const USERS = Number(process.env.SEED_LOAD_USERS || 10_000);
const POSTS = Number(process.env.SEED_LOAD_POSTS || 100_000);
const CALLS = Number(process.env.SEED_LOAD_CALLS || 2_000);
const VIEWERS = Number(process.env.SEED_LOAD_VIEWERS || 20);

async function createScratchDb() {
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [SCRATCH]);
    if (exists.rows.length === 0) await admin.query(`CREATE DATABASE ${SCRATCH}`);
  } finally {
    await admin.end();
  }
  const r = spawnSync(process.execPath, [require.resolve('ts-node/dist/bin.js'), 'src/database/migrate.ts'], {
    cwd: path.resolve(__dirname, '..'), env: process.env, encoding: 'utf-8',
  });
  if (r.status !== 0) throw new Error(`migrate failed on ${SCRATCH}:\n${r.stdout}\n${r.stderr}`);
}

async function fill(db: Client) {
  const t0 = Date.now();
  await db.query(`TRUNCATE users RESTART IDENTITY CASCADE`);
  await db.query(
    `INSERT INTO users (id, email, password_hash, full_name, account_tier, total_raves)
     SELECT uuid_generate_v4(), 'load-' || g || '@load.local', 'x', 'Load User ' || g, (g % 20 = 0)::int, (random() * 30)::int
     FROM generate_series(1, $1) g`, [USERS]);
  await db.query(
    `INSERT INTO user_profiles (user_id, primary_craft_id, secondary_craft_id, bio)
     SELECT id, 1 + (abs(hashtext(id::text)) % 24), 1 + (abs(hashtext(id::text || 'b')) % 24), 'Bio for load testing'
     FROM users`);
  await db.query(
    `INSERT INTO user_locations (user_id, home_city, home_state, live_coordinates)
     SELECT id,
            (ARRAY['Mumbai','Bengaluru','Chennai','Delhi','Pune','Hyderabad'])[1 + (abs(hashtext(id::text)) % 6)],
            'State',
            CASE WHEN abs(hashtext(id::text || 'l')) % 2 = 0
                 THEN ST_SetSRID(ST_MakePoint(72.8 + random() * 0.6, 18.9 + random() * 0.5), 4326)::geography END
     FROM users`);
  await db.query(`INSERT INTO user_settings (user_id, intent) SELECT id, (ARRAY['crew','recruiter','both'])[1 + (abs(hashtext(id::text)) % 3)] FROM users ON CONFLICT DO NOTHING`);
  await db.query(
    `INSERT INTO user_interests (user_id, interest_id, source)
     SELECT u.id, 1 + (abs(hashtext(u.id::text || k)) % 48), 'onboarding'
     FROM users u, generate_series(1, 5) k ON CONFLICT DO NOTHING`);
  await db.query(
    `INSERT INTO identity_verifications (user_id, provider, provider_ref, status, consent_at, verified_at)
     SELECT id, 'stub', 'load-' || id::text, 'verified', NOW(), NOW() FROM users WHERE abs(hashtext(id::text)) % 5 = 0`);
  await db.query(
    `INSERT INTO follows (follower_id, followee_id)
     SELECT a.id, b.id FROM (SELECT id, row_number() OVER () rn FROM users) a
     JOIN (SELECT id, row_number() OVER () rn FROM users) b ON b.rn = 1 + ((a.rn * 7 + 13) % $1)
     WHERE a.id <> b.id ON CONFLICT DO NOTHING`, [USERS]);
  await db.query(
    `INSERT INTO posts (id, author_id, kind, body, status, created_at)
     SELECT uuid_generate_v4(), u.id, 'text', 'Load test post ' || g, 'active', NOW() - (random() * interval '30 days')
     FROM generate_series(1, $1) g
     JOIN LATERAL (SELECT id FROM users OFFSET (g % $2) LIMIT 1) u ON true`, [POSTS, USERS]);
  await db.query(
    `INSERT INTO post_interests (post_id, interest_id)
     SELECT p.id, 1 + (abs(hashtext(p.id::text || k)) % 48) FROM posts p, generate_series(1, 2) k ON CONFLICT DO NOTHING`);
  await db.query(
    `INSERT INTO post_reactions (post_id, user_id)
     SELECT p.id, u.id FROM (SELECT id, row_number() OVER () rn FROM posts) p
     JOIN (SELECT id, row_number() OVER () rn FROM users) u ON u.rn = 1 + ((p.rn * 31 + 5) % $1)
     WHERE p.rn % 3 = 0 ON CONFLICT DO NOTHING`, [USERS]);
  await db.query(
    `INSERT INTO post_comments (post_id, author_id, body)
     SELECT p.id, u.id, 'Load test comment' FROM (SELECT id, row_number() OVER () rn FROM posts) p
     JOIN (SELECT id, row_number() OVER () rn FROM users) u ON u.rn = 1 + ((p.rn * 17 + 3) % $1)
     WHERE p.rn % 5 = 0`, [USERS]);
  await db.query(
    `INSERT INTO crew_calls (poster_id, title, target_craft_id, required_skills, start_date, end_date, location_city, location_state,
                             location_coordinates, radius_km, urgency, status, expires_at)
     SELECT u.id, 'Load call ' || g, 1 + (g % 24), ARRAY['Skill ' || (g % 10)], CURRENT_DATE + 5, CURRENT_DATE + 7, 'Mumbai', 'State',
            ST_SetSRID(ST_MakePoint(72.8 + random() * 0.6, 18.9 + random() * 0.5), 4326)::geography, 40,
            (ARRAY['urgent','normal','planned'])[1 + (g % 3)], 'OPEN', NOW() + interval '10 days'
     FROM generate_series(1, $1) g JOIN LATERAL (SELECT id FROM users OFFSET (g % $2) LIMIT 1) u ON true`, [CALLS, USERS]);
  await db.query('ANALYZE');
  console.log(`Filled ${USERS} users, ${POSTS} posts, ${CALLS} crew calls in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(0.95 * xs.length) - 1)];
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

async function main() {
  console.log(`seed-load on ${SCRATCH} (users=${USERS}, posts=${POSTS}, calls=${CALLS}, viewers=${VIEWERS})`);
  await createScratchDb();
  const db = new Client({ connectionString: dbUrl.toString() });
  await db.connect();
  try {
    await fill(db);
    const viewers = (await db.query(`SELECT id FROM users ORDER BY id LIMIT $1`, [VIEWERS])).rows.map((r) => r.id as string);

    // Load the app modules only now, after DATABASE_URL points at the scratch database.
    const { pool } = await import('../src/config/database');
    const { redis } = await import('../src/config/redis');
    const { loadViewer, generateCandidates } = await import('../src/feed/candidates');
    const { rankFeed } = await import('../src/feed/ranker');
    const { feedService } = await import('../src/feed/feed.service');

    // 1. Record the generator queries for one viewer, then EXPLAIN ANALYZE each.
    const recorded: { text: string; params: any[] }[] = [];
    const realQuery = pool.query.bind(pool) as (...a: any[]) => Promise<any>;
    (pool as any).query = (text: any, params?: any[]) => {
      if (typeof text === 'string' && /^\s*(SELECT|WITH)/i.test(text)) recorded.push({ text, params: params ?? [] });
      return realQuery(text, params);
    };
    const first = await loadViewer(viewers[0]);
    await generateCandidates(first);
    (pool as any).query = realQuery;
    const generators = recorded.filter((q) => /FROM posts p|FROM crew_calls c|FROM users u\s+JOIN user_profiles up/i.test(q.text));
    console.log(`\nEXPLAIN ANALYZE per generator (${generators.length} queries):`);
    let n = 0;
    for (const q of generators) {
      n++;
      const plan = await realQuery(`EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${q.text}`, q.params);
      const lines: string[] = plan.rows.map((r: any) => r['QUERY PLAN']);
      const exec = lines.find((l) => l.startsWith('Execution Time')) ?? 'n/a';
      const label = q.text.replace(/\s+/g, ' ').trim().slice(0, 150);
      console.log(`  [${n}] ${exec}  <- ${label}`);
      if (process.env.SEED_LOAD_PLANS === '1') console.log(lines.map((l) => `        ${l}`).join('\n'));
    }

    // 2. Snapshot build and page timings across viewers (warm run first).
    await redis.flushdb();
    const build: number[] = [];
    const rank: number[] = [];
    const firstPage: number[] = [];
    const nextPage: number[] = [];
    for (const id of viewers) {
      const t = Date.now();
      const loaded = await loadViewer(id);
      const cands = await generateCandidates(loaded);
      const tBuilt = Date.now();
      rankFeed({ viewer: loaded.viewer, candidates: cands, now: Date.now(), limit: 120 });
      const tRanked = Date.now();
      build.push(tBuilt - t);
      rank.push(tRanked - tBuilt);
    }
    for (const id of viewers) {
      const t = Date.now();
      const page = await feedService.getFeed(id, { limit: 20, filter: 'for_you' });
      firstPage.push(Date.now() - t);
      if (page.cursor) {
        const t2 = Date.now();
        await feedService.getFeed(id, { limit: 20, filter: 'for_you', cursor: page.cursor });
        nextPage.push(Date.now() - t2);
      }
    }
    const row = (label: string, xs: number[]) =>
      console.log(`  ${label.padEnd(44)} avg ${avg(xs).toFixed(0).padStart(5)} ms   p95 ${String(p95(xs)).padStart(5)} ms   (n=${xs.length})`);
    console.log(`\nTimings over ${viewers.length} viewers:`);
    row('candidate generation (all generators)', build);
    row('pure ranking of the candidates', rank);
    row('GET /feed first page (build + hydrate + snapshot)', firstPage);
    row('GET /feed next page (snapshot slice + hydrate)', nextPage);
    console.log('\nTargets (unmeasured before this run): snapshot build under 300 ms, hydration under 50 ms.');
    await pool.end();
    redis.disconnect();
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error('seed-load failed:', err);
  process.exit(1);
});
