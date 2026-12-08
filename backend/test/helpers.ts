import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { pool, query } from '../src/config/database';
import { redis } from '../src/config/redis';
import { config } from '../src/config';

export { app, query, redis };

export const API = '/api/v1';

/** Empty every table except the craft list, and clear Redis db 1. Call in beforeAll/beforeEach. */
export async function resetAll(): Promise<void> {
  const tables = await query(
    `SELECT tablename FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename NOT IN ('_migrations', 'crafts_taxonomy', 'interests', 'spatial_ref_sys')`
  );
  const list = tables.rows.map((r: { tablename: string }) => `"${r.tablename}"`).join(', ');
  await query(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
  await waitForRedis();
  await redis.flushdb();
}

export async function waitForRedis(timeoutMs = 10000): Promise<void> {
  const start = Date.now();
  while (redis.status !== 'ready') {
    if (Date.now() - start > timeoutMs) throw new Error('Redis did not become ready');
    await new Promise((r) => setTimeout(r, 100));
  }
}

export async function closeAll(): Promise<void> {
  await pool.end().catch(() => {});
  redis.disconnect();
}

export async function craftIds(count = 2): Promise<number[]> {
  const rows = await query(`SELECT id FROM crafts_taxonomy ORDER BY id LIMIT $1`, [count]);
  return rows.rows.map((r: { id: number }) => r.id);
}

export interface TestUser {
  id: string;
  email: string;
  token: string;
}

export function tokenFor(user: { id: string; email: string }, claims: { tier?: number; raves?: number } = {}): string {
  return jwt.sign(
    { userId: user.id, email: user.email, accountTier: claims.tier ?? 0, totalRaves: claims.raves ?? 0 },
    config.jwt.secret,
    { expiresIn: '1h' }
  );
}

/**
 * Insert a user straight into the database and sign a token for it. The token
 * claims are frozen at creation, so later DB changes do not show up in the JWT.
 */
export async function createUser(
  opts: { name?: string; tier?: number; raves?: number; craftId?: number } = {}
): Promise<TestUser> {
  const id = randomUUID();
  const email = `user-${id.slice(0, 8)}@test.local`;
  await query(
    `INSERT INTO users (id, email, password_hash, full_name, account_tier, total_raves)
     VALUES ($1, $2, 'not-a-real-hash', $3, $4, $5)`,
    [id, email, opts.name || `Test ${id.slice(0, 4)}`, opts.tier ?? 0, opts.raves ?? 0]
  );
  await query(`INSERT INTO user_profiles (user_id, primary_craft_id) VALUES ($1, $2)`, [id, opts.craftId ?? null]);
  return { id, email, token: tokenFor({ id, email }, { tier: opts.tier, raves: opts.raves }) };
}

export function authed(token: string) {
  return {
    get: (url: string) => request(app).get(API + url).set('Authorization', `Bearer ${token}`),
    post: (url: string) => request(app).post(API + url).set('Authorization', `Bearer ${token}`),
    patch: (url: string) => request(app).patch(API + url).set('Authorization', `Bearer ${token}`),
    put: (url: string) => request(app).put(API + url).set('Authorization', `Bearer ${token}`),
    delete: (url: string) => request(app).delete(API + url).set('Authorization', `Bearer ${token}`),
  };
}

export async function setLiveLocation(userId: string, lat: number, lon: number, city = 'Mumbai'): Promise<void> {
  await query(
    `INSERT INTO user_locations (user_id, home_city, home_state, live_coordinates)
     VALUES ($1, $2, 'Maharashtra', ST_SetSRID(ST_MakePoint($3::float8, $4::float8), 4326)::geography)
     ON CONFLICT (user_id) DO UPDATE SET live_coordinates = EXCLUDED.live_coordinates`,
    [userId, city, lon, lat]
  );
}

export async function setAvailable(userId: string, from: string, to: string, status = 'available'): Promise<void> {
  await query(
    `INSERT INTO user_availability (user_id, available_from, available_to, status) VALUES ($1, $2::date, $3::date, $4)`,
    [userId, from, to, status]
  );
}

export async function addSkill(userId: string, skill: string): Promise<void> {
  await query(`INSERT INTO user_skills (user_id, skill_name) VALUES ($1, $2)`, [userId, skill]);
}

/** Date as YYYY-MM-DD, `days` from today (UTC). */
export function day(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

export function crewCallBody(craftId: number, extra: Record<string, unknown> = {}) {
  return {
    title: 'Two-day commercial shoot',
    target_craft_id: craftId,
    start_date: day(10),
    end_date: day(12),
    ...extra,
  };
}

/** Poll until `fn` returns a truthy value (for fire-and-forget work such as notifications and push). */
export async function eventually<T>(fn: () => Promise<T>, timeoutMs = 8000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - start > timeoutMs) throw new Error('Condition not met in time');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Mark a user as identity-verified straight in the database (no vendor involved). */
export async function verifyUser(userId: string): Promise<void> {
  await query(
    `INSERT INTO identity_verifications (user_id, provider, provider_ref, status, consent_at, verified_at)
     VALUES ($1, 'stub', 'test-' || uuid_generate_v4()::text, 'verified', NOW(), NOW())
     ON CONFLICT DO NOTHING`,
    [userId]
  );
}
