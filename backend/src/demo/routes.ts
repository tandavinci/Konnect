/**
 * Demo mode routes. Mounted only when DEMO_MODE=true (never in production).
 * Serves in-memory data so the apps run without Postgres or Redis. Crew calls,
 * applications, teams, notifications and profile tags keep state until restart.
 * backend/test/demo-parity.test.ts checks that response shapes match the real API.
 */

import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config';
import { validate } from '../middleware/validate';
import { nearbyQuerySchema } from '../validators/location.validators';
import { createJobSchema } from '../validators/job.validators';
import { parsePagination, paginatedResponse } from '../utils/pagination';
import {
  createCrewCallSchema,
  crewCallListQuerySchema,
  applyToCrewCallSchema,
  respondToApplicationSchema,
  updateCrewCallSchema,
  briefInitSchema,
  briefCompleteSchema,
  MAX_BRIEF_BYTES,
} from '../validators/crewcall.validators';
import { updateSettingsSchema } from '../validators/settings.validators';
import { startVerificationSchema, stubCompleteSchema } from '../validators/verification.validators';
import { VERIFICATION_PURPOSE } from '../services/verification.service';
import { setInterestsSchema } from '../validators/interests.validators';
import { setProfileLinksSchema } from '../validators/profile.validators';
import { classifyLink } from '../utils/links';
import { addSkillSchema, addEquipmentSchema, setAvailabilitySchema, availableTodaySchema, updateMyProfileSchema } from '../validators/profile.validators';
import {
  createTeamSchema,
  createTeamFromCrewCallSchema,
  teamMessageSchema,
  teamMessageParamsSchema,
  addTeamMemberSchema,
} from '../validators/team.validators';
import {
  demoUsers,
  demoCrafts,
  demoJobs,
  demoComments,
  demoNotifications,
  demoChatRooms,
  demoChatMessages,
  demoInterests,
  demoUserInterests,
} from './data';

const router = Router();

// Helper to extract user from token
function getUserFromToken(req: Request) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return null;
  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, config.jwt.secret) as any;
    return demoUsers.find((u) => u.id === decoded.userId) || null;
  } catch {
    return null;
  }
}

function requireUser(req: Request, res: Response) {
  const user = getUserFromToken(req);
  if (!user) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
    return null;
  }
  return user;
}

function paginate<T>(items: T[], req: Request) {
  const p = parsePagination(req.query as any);
  return paginatedResponse(items.slice(p.offset, p.offset + p.limit), items.length, p);
}

// Real job rows are job_postings.* (jobBase), plus joins for the list and detail views.
function jobBase(j: any) {
  return {
    id: j.id, poster_id: j.poster_id, target_craft_id: j.target_craft_id, title: j.title, description: j.description,
    location: j.location ?? null, budget_range: j.budget_range ?? null, status: j.status,
    created_at: j.created_at, updated_at: j.updated_at ?? j.created_at,
    project_type: (j.project_type ?? null) as string | null, shift_hours: (j.shift_hours ?? null) as number | null,
    overtime_policy: (j.overtime_policy ?? null) as string | null, perks: (j.perks ?? []) as string[],
    brief_file_key: null as string | null,
  };
}

function jobListRow(j: any) {
  // COUNT(*) is a string in the real API, so it is one here too.
  return {
    ...jobBase(j), poster_name: j.poster_name, poster_raves: j.poster_raves,
    target_craft: j.target_craft, department: j.department,
    comment_count: String(demoComments.filter((c) => c.job_id === j.id).length),
  };
}

function jobDetailRow(j: any) {
  const poster = demoUsers.find((u) => u.id === j.poster_id);
  return {
    ...jobBase(j), poster_name: j.poster_name, poster_raves: j.poster_raves, poster_tier: poster?.account_tier ?? 0,
    poster_headshot: poster?.headshot_url ?? null, target_craft: j.target_craft, department: j.department,
  };
}

function craftById(id: number) {
  return demoCrafts.find((c) => c.id === id) || null;
}

// Same fields as the real login, register and refresh responses.
function authUser(u: any) {
  return { id: u.id, email: u.email, full_name: u.full_name, account_tier: u.account_tier, total_raves: u.total_raves, created_at: u.created_at };
}

// Same fields as the real user_settings row. One per demo user, created on first read.
const demoSettings = new Map<string, any>();
function settingsFor(userId: string) {
  let s = demoSettings.get(userId);
  if (!s) {
    s = {
      intent: 'both', theme: 'system', interests_completed_at: null, interests_skipped_at: null,
      tracking_consent: false, tracking_consent_at: null, updated_at: new Date().toISOString(),
    };
    demoSettings.set(userId, s);
  }
  return s;
}

// Identity verification (test mode only in demo). Same fields as the real GET /verification/status.
const demoVerifications = new Map<string, { status: string; verified_at: string | null; reason_code: string | null }>();
function isVerified(userId: string): boolean {
  return demoVerifications.get(userId)?.status === 'verified';
}
function verificationStatus(userId: string) {
  const v = demoVerifications.get(userId);
  return {
    status: v?.status ?? 'none', verified: v?.status === 'verified', provider: 'stub', is_stub: true,
    verified_at: v?.verified_at ?? null, reason_code: v?.reason_code ?? null, purpose: VERIFICATION_PURPOSE,
  };
}

// Profile links per user, same fields as the real rows.
const demoLinks = new Map<string, { id: string; label: string; url: string; platform: string; position: number }[]>();

// Follows: follower id -> set of followee ids.
const demoFollows = new Map<string, Set<string>>();
function followCounts(viewerId: string | null, userId: string) {
  let follower_count = 0;
  for (const set of demoFollows.values()) if (set.has(userId)) follower_count++;
  return { following: viewerId ? !!demoFollows.get(viewerId)?.has(userId) : false, follower_count, following_count: demoFollows.get(userId)?.size ?? 0 };
}

// Same fields as the real GET /auth/me (authService.getMe).
function meUser(u: any) {
  const craft = demoCrafts.find((c) => c.craft_name === u.primary_craft);
  return {
    ...authUser(u), bio: u.bio, headshot_url: u.headshot_url, portfolio_urls: u.portfolio_urls ?? null,
    primary_craft_id: craft?.id ?? null, secondary_craft_id: u.secondary_craft_id ?? null,
    primary_craft: u.primary_craft, primary_department: u.primary_department, home_city: u.home_city, home_state: u.home_state,
    verified: isVerified(u.id), settings: settingsFor(u.id),
  };
}

function generateTokens(user: any) {
  const payload = { userId: user.id, email: user.email, accountTier: user.account_tier, totalRaves: user.total_raves };
  const access_token = jwt.sign(payload, config.jwt.secret, { expiresIn: '7d' } as jwt.SignOptions);
  const refresh_token = 'demo-refresh-' + user.id;
  return { access_token, refresh_token, token_type: 'Bearer', expires_in: '7d' };
}

// ===== AUTH =====
router.post('/auth/register', (req: Request, res: Response) => {
  const { email, password, full_name } = req.body;
  const existing = demoUsers.find((u) => u.email === email);
  if (existing) return res.status(409).json({ error: { code: 'EMAIL_EXISTS', message: 'There\'s already an account with that email. Log in instead.' } });

  const newUser = {
    id: randomUUID(),
    email,
    password_hash: bcrypt.hashSync(password, 10),
    full_name,
    account_tier: 0,
    total_raves: 0,
    created_at: new Date().toISOString(),
    bio: null,
    primary_craft: null,
    primary_department: null,
    home_city: null,
    home_state: null,
    headshot_url: null,
  };
  demoUsers.push(newUser as any);

  const tokens = generateTokens(newUser);
  res.status(201).json({ data: { user: authUser(newUser), ...tokens } });
});

router.post('/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body;
  const user = demoUsers.find((u) => u.email === email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'That email and password don\'t match. Check both and try again.' } });
  }

  const tokens = generateTokens(user);
  res.json({ data: { user: authUser(user), ...tokens } });
});

router.post('/auth/refresh', (req: Request, res: Response) => {
  const { refresh_token } = req.body;
  const userId = refresh_token?.replace('demo-refresh-', '');
  const user = demoUsers.find((u) => u.id === userId);
  if (!user) return res.status(401).json({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'Your session is no longer valid. Log in again.' } });

  const tokens = generateTokens(user);
  res.json({ data: { user: authUser(user), ...tokens } });
});

router.get('/auth/me', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.json({ data: meUser(user) });
});

router.post('/auth/logout', (_req: Request, res: Response) => {
  res.json({ data: { message: 'Logged out' } });
});

router.post('/auth/change-password', (req: Request, res: Response) => {
  res.json({ data: { message: 'Password changed' } });
});

// ===== SETTINGS =====
router.get('/settings', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: settingsFor(user.id) });
});

router.put('/settings', validate(updateSettingsSchema), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const s = settingsFor(user.id);
  const { intent, theme, tracking_consent } = req.body;
  if (intent !== undefined) s.intent = intent;
  if (theme !== undefined) s.theme = theme;
  if (tracking_consent !== undefined) {
    if (tracking_consent !== s.tracking_consent) s.tracking_consent_at = new Date().toISOString();
    s.tracking_consent = tracking_consent;
  }
  s.updated_at = new Date().toISOString();
  res.json({ data: s });
});

// ===== RAVES =====
// ===== VERIFICATION =====
router.get('/verification/status', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: verificationStatus(user.id) });
});
router.post('/verification/start', validate(startVerificationSchema), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (isVerified(user.id)) return res.status(409).json({ error: { code: 'ALREADY_VERIFIED', message: 'You are already verified.' } });
  demoVerifications.set(user.id, { status: 'pending', verified_at: null, reason_code: null });
  res.status(201).json({ data: { ...verificationStatus(user.id), url: '' } });
});
router.post('/verification/stub/complete', validate(stubCompleteSchema), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (demoVerifications.get(user.id)?.status !== 'pending') {
    return res.status(409).json({ error: { code: 'NO_PENDING_VERIFICATION', message: 'Start a verification first.' } });
  }
  const ok = req.body.outcome === 'verified';
  demoVerifications.set(user.id, { status: ok ? 'verified' : 'rejected', verified_at: ok ? new Date().toISOString() : null, reason_code: ok ? null : 'stub_rejected' });
  res.json({ data: verificationStatus(user.id) });
});
router.delete('/verification', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const deleted = demoVerifications.delete(user.id) ? 1 : 0;
  res.json({ data: { deleted } });
});

// ===== FOLLOWS =====
router.get('/follows/:userId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: followCounts(user.id, req.params.userId) });
});
router.post('/follows/:userId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (!isVerified(user.id)) return res.status(403).json({ error: { code: 'IDENTITY_VERIFICATION_REQUIRED', message: 'Verify your identity to do this. It takes about two minutes.' } });
  if (user.id === req.params.userId) return res.status(400).json({ error: { code: 'CANNOT_FOLLOW_SELF', message: 'You can\'t follow yourself.' } });
  if (!demoUsers.some((u) => u.id === req.params.userId)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'We couldn\'t find that person.' } });
  const set = demoFollows.get(user.id) ?? new Set<string>();
  set.add(req.params.userId);
  demoFollows.set(user.id, set);
  notify(req.params.userId, 'NEW_FOLLOWER', 'New follower', `${user.full_name} started following you.`, { follower_id: user.id });
  res.json({ data: followCounts(user.id, req.params.userId) });
});
router.delete('/follows/:userId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  demoFollows.get(user.id)?.delete(req.params.userId);
  res.json({ data: followCounts(user.id, req.params.userId) });
});

// ===== INTERESTS =====
router.get('/interests', (_req: Request, res: Response) => {
  res.json({ data: demoInterests });
});
router.get('/interests/me', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const mine = demoUserInterests.get(user.id) ?? [];
  res.json({ data: demoInterests.filter((i) => mine.includes(i.id)) });
});
router.put('/interests/me', validate(setInterestsSchema), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const ids: number[] = Array.from(new Set<number>(req.body.interest_ids));
  if (ids.some((id) => !demoInterests.some((i) => i.id === id))) {
    return res.status(400).json({ error: { code: 'INVALID_INTEREST', message: 'One of those interests is not on the list.' } });
  }
  demoUserInterests.set(user.id, ids);
  const s = settingsFor(user.id);
  s.interests_completed_at = new Date().toISOString();
  s.interests_skipped_at = null;
  res.json({ data: { interests: demoInterests.filter((i) => ids.includes(i.id)), settings: s } });
});
router.post('/interests/skip', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const s = settingsFor(user.id);
  s.interests_skipped_at = new Date().toISOString();
  res.json({ data: s });
});

/** Raves given in this demo session. A Rave is Verified Shoot when both people share a team with a shot day. */
const demoRaves: { id: string; giver_id: string; receiver_id: string; context: string; created_at: string }[] = [];
function sharedShotTeam(a: string, b: string): string | null {
  for (const t of demoTeams) {
    const ids = demoTeamMembers.filter((m) => m.team_id === t.id && m.status === 'active').map((m) => m.user_id);
    if (ids.includes(a) && ids.includes(b) && teamHasShotDay(t.id)) return t.id;
  }
  return null;
}
router.get('/raves/feed', (req: Request, res: Response) => {
  const feed = demoUsers
    .filter((u) => u.total_raves > 0)
    .sort((a, b) => b.total_raves - a.total_raves)
    .map((u) => ({
      id: u.id,
      full_name: u.full_name,
      total_raves: u.total_raves,
      craft_name: u.primary_craft,
      department: u.primary_department,
      bio: u.bio,
      home_city: u.home_city,
      home_state: u.home_state,
      headshot_url: u.headshot_url,
      velocity_score: u.total_raves / Math.pow(24, 1.5),
    }));

  res.json({ data: { data: feed, pagination: { page: 1, limit: 20, total: feed.length, totalPages: 1 } } });
});

router.get('/raves/leaderboard', (req: Request, res: Response) => {
  const leaderboard = demoUsers
    .sort((a, b) => b.total_raves - a.total_raves)
    .slice(0, 10)
    .map((u) => ({ id: u.id, full_name: u.full_name, total_raves: u.total_raves, craft_name: u.primary_craft, home_city: u.home_city }));
  res.json({ data: leaderboard });
});

router.post('/raves/:receiverId', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  const verified_shoot = sharedShotTeam(user.id, req.params.receiverId) !== null;
  const row = { id: `rave-${Date.now()}`, giver_id: user.id, receiver_id: req.params.receiverId, context: req.body.context || 'Portfolio Appreciation', created_at: new Date().toISOString() };
  if (!demoRaves.some((r) => r.giver_id === row.giver_id && r.receiver_id === row.receiver_id)) demoRaves.push(row);
  res.status(201).json({ data: { ...row, verified_shoot } });
});

router.delete('/raves/:receiverId', (req: Request, res: Response) => {
  res.json({ data: { revoked: true } });
});

router.get('/raves/check/:receiverId', (req: Request, res: Response) => {
  res.json({ data: { hasRaved: false } });
});

router.get('/raves/user/:userId', (req: Request, res: Response) => {
  const user = demoUsers.find((u) => u.id === req.params.userId);
  const rows = demoRaves.filter((r) => r.receiver_id === req.params.userId).map((r) => {
    const giver = demoUsers.find((u) => u.id === r.giver_id);
    return {
      id: r.id, giver_id: r.giver_id, context: r.context, verified_shoot: sharedShotTeam(r.giver_id, r.receiver_id) !== null, created_at: r.created_at,
      giver_name: giver?.full_name ?? null, giver_headshot: giver?.headshot_url ?? null, giver_craft: giver?.primary_craft ?? null,
    };
  });
  res.json({ data: { data: rows, pagination: { page: 1, limit: 20, total: user?.total_raves || 0, totalPages: 1 } } });
});

// ===== JOBS =====
router.get('/jobs', (req: Request, res: Response) => {
  let jobs = [...demoJobs];
  if (req.query.status) jobs = jobs.filter((j) => j.status === req.query.status);
  res.json({ data: paginate(jobs.map(jobListRow), req) });
});

router.get('/jobs/:jobId', (req: Request, res: Response) => {
  const job = demoJobs.find((j) => j.id === req.params.jobId);
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This job was closed or removed.' } });
  res.json({ data: jobDetailRow(job) });
});

router.post('/jobs', validate(createJobSchema, 'body'), (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  if (user.account_tier === 0 && user.total_raves < 5) {
    return res.status(403).json({ error: { code: 'INSUFFICIENT_RAVES', message: 'You need 5 Raves to post a job. Collect Raves on your work, or upgrade to Pro.' } });
  }

  const b = req.body;
  const now = new Date().toISOString();
  const craft = craftById(Number(b.target_craft_id));
  const newJob = {
    id: randomUUID(), poster_id: user.id, poster_name: user.full_name, poster_raves: user.total_raves,
    target_craft_id: b.target_craft_id, target_craft: craft?.craft_name ?? null, department: craft?.department ?? null,
    title: b.title, description: b.description, location: b.location || null, budget_range: b.budget_range || null,
    status: 'OPEN', comment_count: 0, created_at: now,
    project_type: b.project_type ?? null, shift_hours: b.shift_hours ?? null, overtime_policy: b.overtime_policy ?? null, perks: b.perks || [],
  };
  demoJobs.push(newJob as any);
  res.status(201).json({ data: jobBase(newJob) });
});

router.patch('/jobs/:jobId', (req: Request, res: Response) => {
  const job = demoJobs.find((j) => j.id === req.params.jobId);
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This job was closed or removed.' } });
  Object.assign(job, req.body);
  res.json({ data: jobBase(job) });
});

router.get('/jobs/:jobId/comments', (req: Request, res: Response) => {
  const comments = demoComments.filter((c) => c.job_id === req.params.jobId);
  res.json({ data: { data: comments, pagination: { page: 1, limit: 20, total: comments.length, totalPages: 1 } } });
});

router.post('/jobs/:jobId/comments', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  const comment = { id: `comment-${Date.now()}`, job_id: req.params.jobId, commenter_id: user.id, commenter_name: user.full_name, commenter_raves: user.total_raves, commenter_craft: user.primary_craft, commenter_city: user.home_city, comment_text: req.body.comment_text, created_at: new Date().toISOString() };
  demoComments.push(comment as any);
  res.status(201).json({ data: comment });
});

// ===== LOCATION =====
router.put('/location/home', (req: Request, res: Response) => {
  res.json({ data: { ...req.body, user_id: 'demo', last_updated_at: new Date().toISOString() } });
});

/** Users who shared a live location this session. Emergency dispatch only reaches these (like the real API). */
const liveUsers = new Set<string>();
router.put('/location/live', (req: Request, res: Response) => {
  const liveUser = getUserFromToken(req);
  if (liveUser) liveUsers.add(liveUser.id);
  res.json({ data: { latitude: req.body.latitude, longitude: req.body.longitude, last_updated_at: new Date().toISOString() } });
});

router.delete('/location/live', (req: Request, res: Response) => {
  const liveUser = getUserFromToken(req);
  if (liveUser) liveUsers.delete(liveUser.id);
  res.json({ data: { cleared: true } });
});

router.get('/location/me', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.json({ data: { home_city: user.home_city, home_state: user.home_state, home_country: 'India', latitude: 19.076, longitude: 72.877 } });
});

router.get('/location/nearby', validate(nearbyQuerySchema, 'query'), (req: Request, res: Response) => {
  const tier = req.query.package_tier as string | undefined;
  const maxRate = req.query.max_day_rate ? parseInt(req.query.max_day_rate as string, 10) : undefined;
  const filtered = tier || maxRate !== undefined;
  // Unfiltered: the first three demo people. Filtered: anyone in the first six who has a matching package.
  const pool = demoUsers.slice(0, filtered ? 6 : 3).filter((u) => matchesPackageFilter(u.id, tier, maxRate));
  const nearby = pool.map((u, i) => ({
    id: u.id, full_name: u.full_name, total_raves: u.total_raves, craft_name: u.primary_craft, home_city: u.home_city, home_state: u.home_state, distance_km: (i + 1) * 3.5,
    packages: packageSummaries(u.id),
  }));
  res.json({ data: { data: nearby, pagination: { page: 1, limit: 20, total: nearby.length, totalPages: 1 }, search: { latitude: parseFloat(req.query.latitude as string), longitude: parseFloat(req.query.longitude as string), radius_km: 25 } } });
});

router.get('/location/search', (req: Request, res: Response) => {
  let results = demoUsers;
  if (req.query.city) results = results.filter((u) => u.home_city?.toLowerCase().includes((req.query.city as string).toLowerCase()));
  const data = results.map((u) => ({ id: u.id, full_name: u.full_name, total_raves: u.total_raves, craft_name: u.primary_craft, home_city: u.home_city, home_state: u.home_state }));
  res.json({ data: { data, pagination: { page: 1, limit: 20, total: data.length, totalPages: 1 } } });
});

router.get('/location/hubs', (_req: Request, res: Response) => {
  res.json({ data: [{ home_city: 'Mumbai', home_state: 'Maharashtra', filmmaker_count: 3 }, { home_city: 'Chennai', home_state: 'Tamil Nadu', filmmaker_count: 1 }, { home_city: 'Hyderabad', home_state: 'Telangana', filmmaker_count: 1 }, { home_city: 'Delhi', home_state: 'Delhi', filmmaker_count: 1 }] });
});

// ===== PROFILES & CRAFTS =====
router.get('/profiles/me/links', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: demoLinks.get(user.id) ?? [] });
});
router.put('/profiles/me/links', validate(setProfileLinksSchema), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const links = (req.body.links as { label: string; url: string }[]).map((l, position) => {
    const c = classifyLink(l.url)!;
    return { id: randomUUID(), label: l.label, url: c.url, platform: c.platform, position };
  });
  demoLinks.set(user.id, links);
  res.json({ data: links });
});
router.get('/profiles/:userId', (req: Request, res: Response) => {
  const user = demoUsers.find((u) => u.id === req.params.userId);
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'We couldn\'t find that profile.' } });
  res.json({ data: {
    id: user.id, full_name: user.full_name, account_tier: user.account_tier, total_raves: user.total_raves, created_at: user.created_at,
    bio: user.bio, portfolio_urls: (user as any).portfolio_urls ?? null, headshot_url: user.headshot_url,
    primary_craft: user.primary_craft, primary_department: user.primary_department,
    secondary_craft: (user as any).secondary_craft ?? null, secondary_department: (user as any).secondary_department ?? null,
    home_city: user.home_city, home_state: user.home_state, verified: isVerified(user.id),
    follower_count: followCounts(null, user.id).follower_count, following_count: followCounts(null, user.id).following_count,
    links: demoLinks.get(user.id) ?? [],
    media: demoMediaFor(user.id, `${req.protocol}://${req.get('host')}`),
  } });
});

router.put('/profiles/me', validate(updateMyProfileSchema), (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  const b = req.body as Record<string, any>;
  const u = user as any;
  if (typeof b.primary_craft_id === 'number') {
    const craft = craftById(b.primary_craft_id);
    if (!craft) return res.status(400).json({ error: { code: 'INVALID_CRAFT', message: 'Pick a craft from the list.' } });
    u.primary_craft = craft.craft_name;
    u.primary_department = craft.department;
  }
  if (b.secondary_craft_id !== undefined) u.secondary_craft_id = b.secondary_craft_id;
  if (b.bio !== undefined) u.bio = b.bio;
  if (b.portfolio_urls !== undefined) u.portfolio_urls = b.portfolio_urls;
  if (b.home_city !== undefined && b.home_state !== undefined) {
    u.home_city = b.home_city;
    u.home_state = b.home_state;
  }
  res.json({ data: meUser(u) });
});

router.put('/profiles', (req: Request, res: Response) => {
  res.json({ data: { message: 'Profile saved' } });
});

router.get('/crafts', (_req: Request, res: Response) => {
  const grouped: Record<string, { id: number; craft_name: string }[]> = {};
  for (const craft of demoCrafts) {
    if (!grouped[craft.department]) grouped[craft.department] = [];
    grouped[craft.department].push({ id: craft.id, craft_name: craft.craft_name });
  }
  res.json({ data: { crafts: demoCrafts, departments: grouped } });
});

router.get('/crafts/:id', (req: Request, res: Response) => {
  const craft = demoCrafts.find((c) => c.id === parseInt(req.params.id));
  if (!craft) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'We couldn\'t find that craft.' } });
  res.json({ data: craft });
});

// ===== CHAT =====
router.get('/chat/rooms', (req: Request, res: Response) => {
  res.json({ data: demoChatRooms });
});

router.post('/chat/rooms', (req: Request, res: Response) => {
  const room = { id: `room-${Date.now()}`, ...req.body, created_at: new Date().toISOString() };
  res.status(201).json({ data: room });
});

router.get('/chat/rooms/:roomId/messages', (req: Request, res: Response) => {
  const messages = demoChatMessages.filter((m) => m.room_id === req.params.roomId);
  res.json({ data: messages });
});

// ===== NOTIFICATIONS =====
// Per-user and stateful: crew call, application and team actions below add rows here.
router.get('/notifications', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const mine = demoNotifications
    .filter((n) => n.user_id === user.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json({ data: paginate(mine, req) });
});

router.post('/notifications/token', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: { id: 'demo-token', user_id: user.id, token: req.body.token, platform: req.body.platform || 'android', updated_at: new Date().toISOString() } });
});

router.delete('/notifications/token', (req: Request, res: Response) => {
  if (!requireUser(req, res)) return;
  res.json({ data: { removed: true } });
});

router.get('/notifications/unread-count', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const count = demoNotifications.filter((n) => n.user_id === user.id && !n.read_at).length;
  res.json({ data: { unread_count: count } });
});

router.patch('/notifications/:id/read', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const notif = demoNotifications.find((n) => n.id === req.params.id && n.user_id === user.id);
  if (notif) (notif as any).read_at = new Date().toISOString();
  res.json({ data: { read: true } });
});

router.post('/notifications/read-all', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  demoNotifications.filter((n) => n.user_id === user.id).forEach((n) => { (n as any).read_at = new Date().toISOString(); });
  res.json({ data: { success: true } });
});

// ===== UPLOAD (mock) =====
router.post('/upload/headshot', (_req: Request, res: Response) => {
  res.json({ data: { url: '/uploads/demo-headshot.jpg', filename: 'demo-headshot.jpg', size: 102400, mimetype: 'image/jpeg' } });
});

router.post('/upload/portfolio', (_req: Request, res: Response) => {
  res.json({ data: { urls: ['/uploads/demo-portfolio-1.jpg'], count: 1 } });
});

// ===== CREW CALLS, PROFILE TAGS, TEAMS =====
// In-memory and stateful, with the same row shapes the real services return
// (SELECT cc.* plus joins). backend/test/demo-parity.test.ts compares them.
const todayIso = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();

function userCraft(userId: string) {
  const u = demoUsers.find((x) => x.id === userId);
  return { craft_name: u?.primary_craft ?? null, home_city: u?.home_city ?? null, headshot_url: u?.headshot_url ?? null };
}

function makeCall(seed: {
  id: string; poster: number; title: string; description: string; craft: number;
  skills: string[]; gear: string[]; start: string; end: string; city: string; state: string;
  radius: number; rate: string; urgency: string; created: string;
  brief?: {
    project_type?: string; shift_hours?: number; overtime_policy?: string; perks?: string[]; production_gear?: string[];
    questions?: string[];
  };
}) {
  return {
    id: seed.id,
    poster_id: demoUsers[seed.poster].id,
    title: seed.title,
    description: seed.description,
    target_craft_id: seed.craft,
    required_skills: seed.skills,
    required_equipment: seed.gear,
    start_date: seed.start,
    end_date: seed.end,
    location_city: seed.city,
    location_state: seed.state,
    location_coordinates: null as string | null,
    radius_km: seed.radius,
    day_rate: seed.rate as string | null,
    budget_notes: null as string | null,
    status: 'OPEN',
    urgency: seed.urgency,
    max_applicants: 20,
    created_at: new Date(seed.created).toISOString(),
    updated_at: new Date(seed.created).toISOString(),
    expires_at: new Date(`${seed.end}T00:00:00Z`).toISOString() as string | null,
    project_type: (seed.brief?.project_type ?? null) as string | null,
    shift_hours: (seed.brief?.shift_hours ?? null) as number | null,
    overtime_policy: (seed.brief?.overtime_policy ?? null) as string | null,
    perks: seed.brief?.perks ?? ([] as string[]),
    production_gear: seed.brief?.production_gear ?? ([] as string[]),
    screening_questions: (seed.brief?.questions ?? []).map((text, i) => ({ id: `q${i + 1}`, text })),
    brief_file_name: null as string | null,
    has_brief: false,
  };
}

const demoCrewCalls = [
  makeCall({
    id: 'cc-1111', poster: 2,
    title: 'Gaffer with ARRI SkyPanel S60 kit, tomorrow in Andheri',
    description: 'Ad film shoot tomorrow at a studio in Andheri East. We need a gaffer who owns an ARRI SkyPanel S60 kit and can run DMX. 12-hour day, call time 7am.',
    craft: 5, skills: ['Lighting Design', 'DMX Programming', 'Studio Lighting'], gear: ['ARRI SkyPanel S60', 'DMX Controller'],
    start: '2026-08-07', end: '2026-08-07', city: 'Mumbai', state: 'Maharashtra', radius: 30, rate: '8000 INR', urgency: 'urgent', created: '2026-08-05',
    brief: {
      project_type: 'Commercial', shift_hours: 12, overtime_policy: '1.5x after 12 hours, paid with the day',
      perks: ['food'], production_gear: ['Stands and flags', 'Generator'],
      questions: ['Do you own the SkyPanel S60 kit, or are you renting it?', 'Can you be on set by 7am tomorrow?'],
    },
  }),
  makeCall({
    id: 'cc-2222', poster: 0,
    title: 'Licensed drone operator, 3-day music video near Lonavala',
    description: 'Music video in the Western Ghats, three days. We need a licensed drone pilot with a DJI Mavic 3 or Inspire 2, comfortable on hill terrain. Bring spare batteries and ND filters.',
    craft: 4, skills: ['Drone Piloting', 'Aerial Cinematography', 'Licensed Pilot'], gear: ['DJI Mavic 3', 'ND Filters'],
    start: '2026-08-15', end: '2026-08-17', city: 'Pune', state: 'Maharashtra', radius: 100, rate: '12000 INR', urgency: 'normal', created: '2026-08-01',
    brief: {
      project_type: 'Music Video', shift_hours: 8, overtime_policy: 'Overtime is flat Rs 1,500 per extra hour',
      perks: ['travel', 'stay', 'food'], production_gear: ['Batteries charging station'],
      questions: ['Which drone licence do you hold, and is it current?'],
    },
  }),
  makeCall({
    id: 'cc-3333', poster: 2,
    title: 'Sound mixer for a 4-week feature shoot from 15 September',
    description: 'Dialogue-heavy drama shooting in Mumbai. We need a sync sound mixer with their own Sound Devices 833 or Zoom F8n kit, and a boom op if you work with one.',
    craft: 9, skills: ['Location Sound', 'Dialogue Recording', 'Boom Operation'], gear: ['Sound Devices 833', 'Sennheiser MKH 416', 'Wireless Lavs'],
    start: '2026-09-15', end: '2026-10-12', city: 'Mumbai', state: 'Maharashtra', radius: 50, rate: '10000 INR', urgency: 'planned', created: '2026-07-28',
  }),
];

type DemoCall = ReturnType<typeof makeCall>;

interface DemoApplication {
  id: string; crew_call_id: string; applicant_id: string; day_rate: string | null; note: string | null;
  status: string; applied_at: string; responded_at: string | null;
  answers: { question_id: string; question: string; answer: string }[];
}

const demoApplications: DemoApplication[] = [
  { id: 'app-1', crew_call_id: 'cc-1111', applicant_id: demoUsers[1].id, day_rate: '10000 INR', note: 'I have the exact gear needed.', status: 'pending', applied_at: new Date('2026-08-05').toISOString(), responded_at: null,
    answers: [
      { question_id: 'q1', question: 'Do you own the SkyPanel S60 kit, or are you renting it?', answer: 'I own two S60s and a DMX controller.' },
      { question_id: 'q2', question: 'Can you be on set by 7am tomorrow?', answer: 'Yes, I can be there by 6:30.' },
    ] },
];

const demoSkills: any[] = [
  { id: 's1', user_id: demoUsers[1].id, skill_name: 'Natural Light', category: 'technical', created_at: nowIso() },
  { id: 's2', user_id: demoUsers[1].id, skill_name: 'Steadicam', category: 'technical', created_at: nowIso() },
  { id: 's3', user_id: demoUsers[1].id, skill_name: 'Color Grading', category: 'software', created_at: nowIso() },
];
const demoEquipment: any[] = [
  { id: 'e1', user_id: demoUsers[1].id, equipment_name: 'RED Komodo', brand: 'RED', category: 'camera', owns: true, created_at: nowIso() },
  { id: 'e2', user_id: demoUsers[1].id, equipment_name: 'DJI Ronin RS3 Pro', brand: 'DJI', category: 'grip', owns: true, created_at: nowIso() },
];
const demoAvailability: any[] = [
  { id: 'a1', user_id: demoUsers[1].id, status: 'available', available_from: '2026-08-10', available_to: '2026-09-30', day_rate: '8000 INR', notes: null, created_at: nowIso() },
];

interface DemoTeam {
  id: string; name: string; description: string | null; owner_id: string; crew_call_id: string | null;
  status: string; project_start: string | null; project_end: string | null; location: string | null; created_at: string;
}
interface DemoMember { id: string; team_id: string; user_id: string; role: string; status: string; joined_at: string }
interface DemoTeamMessage { id: string; team_id: string; sender_id: string; message_text: string; message_type: string; created_at: string; channel_id?: string; card?: Record<string, unknown> | null; pinned_at?: string | null }

const demoTeams: DemoTeam[] = [
  {
    id: '5ea11111-1111-4111-8111-111111111111', name: 'Sunrise Road: crew',
    description: 'Core crew for Sunrise Road, a Mumbai feature shooting 1 September to 15 October.',
    owner_id: demoUsers[2].id, crew_call_id: null, status: 'active',
    project_start: '2026-09-01', project_end: '2026-10-15', location: 'Mumbai', created_at: new Date('2026-08-01T10:00:00').toISOString(),
  },
];
const demoTeamMembers: DemoMember[] = [
  { id: 'tmem-1', team_id: '5ea11111-1111-4111-8111-111111111111', user_id: demoUsers[2].id, role: 'Producer / Owner', status: 'active', joined_at: new Date('2026-08-01T10:00:00').toISOString() },
  { id: 'tmem-2', team_id: '5ea11111-1111-4111-8111-111111111111', user_id: demoUsers[1].id, role: 'Cinematographer', status: 'active', joined_at: new Date('2026-08-01T10:01:00').toISOString() },
  { id: 'tmem-3', team_id: '5ea11111-1111-4111-8111-111111111111', user_id: demoUsers[0].id, role: 'Director', status: 'active', joined_at: new Date('2026-08-01T10:02:00').toISOString() },
  { id: 'tmem-4', team_id: '5ea11111-1111-4111-8111-111111111111', user_id: demoUsers[3].id, role: 'Editor', status: 'active', joined_at: new Date('2026-08-01T10:03:00').toISOString() },
];
const demoTeamMessages: DemoTeamMessage[] = [
  { id: 'tm-1', team_id: '5ea11111-1111-4111-8111-111111111111', sender_id: demoUsers[2].id, message_text: 'Lantern Reel Films started the team.', message_type: 'system', created_at: new Date('2026-08-01T10:00:00').toISOString() },
  { id: 'tm-2', team_id: '5ea11111-1111-4111-8111-111111111111', sender_id: demoUsers[2].id, message_text: 'Call sheet for the first week goes out Friday. Please confirm your dates by Thursday.', message_type: 'text', created_at: new Date('2026-08-01T10:05:00').toISOString() },
  { id: 'tm-3', team_id: '5ea11111-1111-4111-8111-111111111111', sender_id: demoUsers[1].id, message_text: 'Thanks. Is there a location recce before the shoot starts?', message_type: 'text', created_at: new Date('2026-08-01T11:30:00').toISOString() },
  { id: 'tm-4', team_id: '5ea11111-1111-4111-8111-111111111111', sender_id: demoUsers[0].id, message_text: 'Yes, this Saturday. I\'ll drop the location pins here tonight.', message_type: 'text', created_at: new Date('2026-08-02T09:00:00').toISOString() },
  { id: 'tm-5', team_id: '5ea11111-1111-4111-8111-111111111111', sender_id: demoUsers[2].id, message_text: 'Recce tomorrow, 7am at the Film City gate.', message_type: 'text', created_at: new Date('2026-08-05T18:00:00').toISOString() },
];

function notify(userId: string, type: string, title: string, body: string, data: Record<string, unknown>) {
  demoNotifications.push({
    id: `notif-${randomUUID()}`, user_id: userId, type, title, body, data: { ...data, type },
    read_at: null as any, created_at: nowIso(),
  } as any);
}

function applicationCount(callId: string): string {
  // The real query returns COUNT(*) as a string (pg bigint), so the demo does too.
  return String(demoApplications.filter((a) => a.crew_call_id === callId).length);
}

function callWithJoins(call: DemoCall) {
  const poster = demoUsers.find((u) => u.id === call.poster_id);
  const craft = craftById(call.target_craft_id);
  return {
    ...call,
    poster_name: poster?.full_name ?? null,
    poster_raves: poster?.total_raves ?? 0,
    target_craft: craft?.craft_name ?? null,
    department: craft?.department ?? null,
    application_count: applicationCount(call.id),
  };
}

function findCall(id: string): DemoCall | undefined {
  return demoCrewCalls.find((c) => c.id === id);
}

function notFound(res: Response, message: string) {
  return res.status(404).json({ error: { code: 'NOT_FOUND', message } });
}

function forbidden(res: Response, message: string) {
  return res.status(403).json({ error: { code: 'FORBIDDEN', message } });
}

// Fixed paths first, then /:id, as in the real router.
router.get('/crew-calls/my/applications', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const rows = demoApplications
    .filter((a) => a.applicant_id === user.id)
    .map((a) => {
      const call = findCall(a.crew_call_id)!;
      return {
        ...a,
        title: call.title, start_date: call.start_date, end_date: call.end_date, call_status: call.status,
        location_city: call.location_city, craft_name: craftById(call.target_craft_id)?.craft_name ?? null,
        poster_name: demoUsers.find((u) => u.id === call.poster_id)?.full_name ?? null,
      };
    })
    .sort((a, b) => b.applied_at.localeCompare(a.applied_at));
  res.json({ data: rows });
});

router.get('/crew-calls/profile/skills', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: demoSkills.filter((s) => s.user_id === user.id) });
});

router.post('/crew-calls/profile/skills', validate(addSkillSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const { skill_name, category } = req.body;
  if (demoSkills.some((s) => s.user_id === user.id && s.skill_name === skill_name)) {
    return res.status(409).json({ error: { code: 'DUPLICATE', message: 'You\'ve already added that skill.' } });
  }
  const row = { id: randomUUID(), user_id: user.id, skill_name, category: category || 'general', created_at: nowIso() };
  demoSkills.push(row);
  res.status(201).json({ data: row });
});

router.delete('/crew-calls/profile/skills/:skillId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const i = demoSkills.findIndex((s) => s.id === req.params.skillId && s.user_id === user.id);
  if (i >= 0) demoSkills.splice(i, 1);
  res.json({ data: { removed: true } });
});

router.get('/crew-calls/profile/equipment', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: demoEquipment.filter((e) => e.user_id === user.id) });
});

router.post('/crew-calls/profile/equipment', validate(addEquipmentSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const { equipment_name, brand, category, owns } = req.body;
  if (demoEquipment.some((e) => e.user_id === user.id && e.equipment_name === equipment_name)) {
    return res.status(409).json({ error: { code: 'DUPLICATE', message: 'You\'ve already added that gear.' } });
  }
  const row = { id: randomUUID(), user_id: user.id, equipment_name, brand: brand || null, category: category || 'other', owns: owns !== false, created_at: nowIso() };
  demoEquipment.push(row);
  res.status(201).json({ data: row });
});

router.delete('/crew-calls/profile/equipment/:equipmentId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const i = demoEquipment.findIndex((e) => e.id === req.params.equipmentId && e.user_id === user.id);
  if (i >= 0) demoEquipment.splice(i, 1);
  res.json({ data: { removed: true } });
});

router.get('/crew-calls/profile/availability', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const rows = demoAvailability
    .filter((a) => a.user_id === user.id && a.available_to >= todayIso())
    .sort((a, b) => a.available_from.localeCompare(b.available_from));
  res.json({ data: rows });
});

router.post('/crew-calls/profile/availability', validate(setAvailabilitySchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const d = req.body;
  const row = {
    id: randomUUID(), user_id: user.id, status: d.status || 'available',
    available_from: d.available_from, available_to: d.available_to,
    day_rate: d.day_rate || null, notes: d.notes || null, created_at: nowIso(),
  };
  demoAvailability.push(row);
  res.status(201).json({ data: row });
});

router.get('/crew-calls/profile/availability/today', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ data: { available_today: isAvailableToday(user.id) } });
});
router.put('/crew-calls/profile/availability/today', validate(availableTodaySchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  for (let i = demoAvailability.length - 1; i >= 0; i--) {
    if (demoAvailability[i].user_id === user.id && demoAvailability[i].notes === 'available_today') demoAvailability.splice(i, 1);
  }
  if (req.body.available) {
    demoAvailability.push({ id: randomUUID(), user_id: user.id, status: 'available', available_from: todayIso(), available_to: todayIso(), day_rate: null, notes: 'available_today', created_at: nowIso() });
  }
  res.json({ data: { available_today: isAvailableToday(user.id) } });
});
function isAvailableToday(userId: string): boolean {
  return demoAvailability.some((a) => a.user_id === userId && a.status === 'available' && a.available_from <= todayIso() && a.available_to >= todayIso());
}
/** Calls created with a map point (the real API stores it as a geography; the demo only needs to know it is there). */
const callsWithPoint = new Set<string>();
const emergencyCounts = new Map<string, number>();
router.post('/crew-calls/:id/dispatch', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this call can dispatch it.');
  const bad = (code: string, message: string) => res.status(400).json({ error: { code, message } });
  if (call.status !== 'OPEN') return bad('CALL_CLOSED', 'This call is closed.');
  if (call.urgency !== 'urgent') return bad('NOT_URGENT', 'Emergency dispatch is only for calls marked urgent.');
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  if (call.start_date < todayIso() || call.start_date > tomorrow) return bad('NOT_WITHIN_24H', 'Emergency dispatch is for calls starting within the next 24 hours.');
  if (!callsWithPoint.has(call.id)) return bad('NO_LOCATION', 'Add a map location to this call so we know who is within 25 km.');
  const key = `${user.id}:${todayIso()}`;
  if ((emergencyCounts.get(key) || 0) >= 3) {
    return res.status(429).json({ error: { code: 'DAILY_LIMIT_REACHED', message: 'You\'ve sent 3 emergency dispatches today. Try again tomorrow.' } });
  }
  emergencyCounts.set(key, (emergencyCounts.get(key) || 0) + 1);
  // Simulated delivery: coordinates are not stored in the demo, so a shared live location, craft and Available Today stand in for the 25 km radius.
  const craftName = craftById(call.target_craft_id)?.craft_name;
  const targets = demoUsers.filter((u) => u.id !== user.id && u.primary_craft === craftName && liveUsers.has(u.id) && isAvailableToday(u.id));
  for (const t of targets) {
    notify(t.id, 'CREW_CALL_EMERGENCY', `Urgent: ${craftName || 'crew'} needed within 24 hours`, `"${call.title}" is within 25 km of you. Open it to apply with one tap.`, { crewCallId: call.id, crew_call_id: call.id });
  }
  res.json({ data: { notified: targets.length, radius_km: 25 } });
});router.delete('/crew-calls/profile/availability/:availabilityId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const i = demoAvailability.findIndex((a) => a.id === req.params.availabilityId && a.user_id === user.id);
  if (i < 0) return notFound(res, 'We couldn\'t find that availability entry.');
  demoAvailability.splice(i, 1);
  res.json({ data: { removed: true } });
});

router.patch('/crew-calls/applications/:appId', validate(respondToApplicationSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const app = demoApplications.find((a) => a.id === req.params.appId);
  if (!app) return notFound(res, 'We couldn\'t find that application.');
  const call = findCall(app.crew_call_id)!;
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this call can respond.');
  if (app.status !== 'pending') {
    return res.status(409).json({ error: { code: 'ALREADY_RESPONDED', message: 'You\'ve already responded to this application.' } });
  }
  const accept = req.body.accept === true;
  app.status = accept ? 'accepted' : 'rejected';
  app.responded_at = nowIso();
  notify(
    app.applicant_id,
    accept ? 'CREW_CALL_ACCEPTED' : 'CREW_CALL_REJECTED',
    accept ? `You're booked: ${call.title}` : 'Update on your application',
    accept
      ? `You're confirmed for "${call.title}". The poster will be in touch with call times.`
      : `They went with someone else for "${call.title}". New calls near you will show up here.`,
    { crewCallId: call.id, crew_call_id: call.id, applicationId: app.id, application_id: app.id }
  );
  res.json({ data: { status: app.status } });
});

router.get('/crew-calls', validate(crewCallListQuerySchema, 'query'), (req: Request, res: Response) => {
  let calls = demoCrewCalls.filter((c) => c.status === 'OPEN');
  if (req.query.urgency) calls = calls.filter((c) => c.urgency === req.query.urgency);
  if (req.query.craft_id) calls = calls.filter((c) => c.target_craft_id === Number(req.query.craft_id));
  if (req.query.city) {
    const city = String(req.query.city).toLowerCase();
    calls = calls.filter((c) => (c.location_city || '').toLowerCase().includes(city));
  }
  const rank: Record<string, number> = { urgent: 0, normal: 1, planned: 2 };
  calls = [...calls].sort((a, b) => (rank[a.urgency] ?? 1) - (rank[b.urgency] ?? 1) || b.created_at.localeCompare(a.created_at));
  res.json({ data: paginate(calls.map(callWithJoins), req) });
});

router.post('/crew-calls', validate(createCrewCallSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const d = req.body;
  if (d.start_date > d.end_date) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'The end date can\'t be before the start date.' } });
  }
  // Shield Check on the stored user, not the token, like the real service.
  if (user.account_tier === 0 && user.total_raves < 5) {
    return res.status(403).json({ error: { code: 'INSUFFICIENT_RAVES', message: 'You need 5 Raves to post a crew call. Collect Raves on your work, or upgrade to Pro.' } });
  }
  const now = nowIso();
  const row = {
    id: randomUUID(), poster_id: user.id, title: d.title, description: d.description || null,
    target_craft_id: d.target_craft_id, required_skills: d.required_skills || [], required_equipment: d.required_equipment || [],
    start_date: d.start_date, end_date: d.end_date, location_city: d.location_city || null, location_state: d.location_state || null,
    location_coordinates: null as string | null, radius_km: d.radius_km || 50, day_rate: d.day_rate || null,
    budget_notes: d.budget_notes || null, status: 'OPEN', urgency: d.urgency || 'normal', max_applicants: 20,
    created_at: now, updated_at: now, expires_at: new Date(`${d.end_date}T00:00:00Z`).toISOString() as string | null,
    project_type: (d.project_type ?? null) as string | null, shift_hours: (d.shift_hours ?? null) as number | null,
    overtime_policy: (d.overtime_policy ?? null) as string | null, perks: (d.perks || []) as string[],
    production_gear: (d.production_gear || []) as string[],
    screening_questions: ((d.screening_questions || []) as { text: string }[]).map((q, i) => ({ id: `q${i + 1}`, text: q.text })),
    brief_file_name: null as string | null, has_brief: false,
  };
  demoCrewCalls.push(row);
  if (d.latitude != null && d.longitude != null) callsWithPoint.add(row.id);
  res.status(201).json({ data: row });
});

router.get('/crew-calls/:id', (req: Request, res: Response) => {
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  res.json({ data: { ...callWithJoins(call), poster_headshot: null } });
});

router.get('/crew-calls/:id/matches', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this call can see its matches.');
  const craftName = craftById(call.target_craft_id)?.craft_name;
  const wantSkills = call.required_skills.map((s) => s.toLowerCase());
  const wantGear = call.required_equipment.map((e) => e.toLowerCase());
  const rows = demoUsers
    .filter((u) => u.id !== call.poster_id && u.primary_craft === craftName)
    .map((u) => {
      const skill_score = demoSkills.filter((s) => s.user_id === u.id && wantSkills.includes(s.skill_name.toLowerCase())).length * 10;
      const equipment_score = demoEquipment.filter((e) => e.user_id === u.id && wantGear.includes(e.equipment_name.toLowerCase())).length * 15;
      return {
        id: u.id, full_name: u.full_name, total_raves: u.total_raves, headshot_url: u.headshot_url,
        craft_name: u.primary_craft, department: u.primary_department, home_city: u.home_city, home_state: u.home_state,
        craft_score: 50, skill_score, equipment_score, availability_score: 20,
        match_score: 50 + skill_score + equipment_score + 20,
      };
    })
    .sort((a, b) => b.match_score - a.match_score || b.total_raves - a.total_raves);
  res.json({ data: rows });
});

router.post('/crew-calls/:id/apply', validate(applyToCrewCallSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.status !== 'OPEN') return res.status(400).json({ error: { code: 'CREW_CALL_CLOSED', message: 'This crew call is closed.' } });
  if (call.poster_id === user.id) return res.status(400).json({ error: { code: 'SELF_APPLY', message: 'You can\'t apply to your own crew call.' } });
  if (demoApplications.some((a) => a.crew_call_id === call.id && a.applicant_id === user.id)) {
    return res.status(409).json({ error: { code: 'ALREADY_APPLIED', message: 'You\'ve already applied to this crew call.' } });
  }
  const given = new Map(((req.body.answers || []) as { question_id: string; answer: string }[]).map((a) => [a.question_id, a.answer.trim()]));
  for (const id of given.keys()) {
    if (!call.screening_questions.some((q) => q.id === id)) {
      return res.status(400).json({ error: { code: 'UNKNOWN_QUESTION', message: 'One of the answers doesn\'t match a question on this call.' } });
    }
  }
  const missing = call.screening_questions.filter((q) => !given.get(q.id));
  if (missing.length > 0) {
    return res.status(400).json({ error: { code: 'ANSWERS_REQUIRED', message: `Answer every screening question before applying (${missing.length} left).` } });
  }
  const application: DemoApplication = {
    id: randomUUID(), crew_call_id: call.id, applicant_id: user.id,
    day_rate: req.body.day_rate || null, note: req.body.note || null,
    status: 'pending', applied_at: nowIso(), responded_at: null,
    answers: call.screening_questions.map((q) => ({ question_id: q.id, question: q.text, answer: given.get(q.id)! })),
  };
  demoApplications.push(application);
  notify(
    call.poster_id, 'CREW_CALL_APPLICATION', 'New application on your crew call',
    `${user.full_name} applied for "${call.title}"`,
    { crewCallId: call.id, crew_call_id: call.id, applicationId: application.id, application_id: application.id, applicantId: user.id }
  );
  res.status(201).json({ data: application });
});

// Brief attachments: demo mode has no private bucket. Init answers like the real API, but nothing can be uploaded,
// so complete never finds the file (same as the profile video in demo mode).
const demoBriefKeys = new Map<string, string>();
router.post('/crew-calls/:id/brief/init', validate(briefInitSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this crew call can attach a brief.');
  if (call.status !== 'OPEN') return res.status(400).json({ error: { code: 'CREW_CALL_CLOSED', message: 'This crew call is closed, so it can\'t be edited.' } });
  const key = `briefs/${call.id}/${randomUUID()}.${(String(req.body.name).match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || 'bin').toLowerCase()}`;
  demoBriefKeys.set(key, user.id);
  res.status(201).json({ data: { key, upload: {
    url: 'about:blank',
    fields: {
      key, bucket: 'demo-private', 'Content-Type': req.body.mime, Policy: 'demo', 'X-Amz-Algorithm': 'demo',
      'X-Amz-Credential': 'demo', 'X-Amz-Date': 'demo', 'X-Amz-Signature': 'demo',
    },
  }, max_bytes: MAX_BRIEF_BYTES, expires_in: 600 } });
});
router.post('/crew-calls/:id/brief/complete', validate(briefCompleteSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this crew call can attach a brief.');
  if (call.status !== 'OPEN') return res.status(400).json({ error: { code: 'CREW_CALL_CLOSED', message: 'This crew call is closed, so it can\'t be edited.' } });
  if (!String(req.body.key).startsWith(`briefs/${call.id}/`)) {
    return res.status(400).json({ error: { code: 'INVALID_KEY', message: 'That upload doesn\'t belong to this crew call.' } });
  }
  demoBriefKeys.delete(req.body.key);
  res.status(400).json({ error: { code: 'UPLOAD_MISSING', message: 'We didn\'t receive that file. Upload it again.' } });
});
router.get('/crew-calls/:id/brief/url', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  return notFound(res, 'This crew call has no brief file.');
});
router.get('/crew-calls/:id/applications', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this call can see applications.');
  const rows = demoApplications
    .filter((a) => a.crew_call_id === call.id)
    .map((a) => {
      const applicant = demoUsers.find((u) => u.id === a.applicant_id);
      return { ...a, full_name: applicant?.full_name ?? null, total_raves: applicant?.total_raves ?? 0, ...userCraft(a.applicant_id) };
    })
    .sort((a, b) => b.applied_at.localeCompare(a.applied_at));
  res.json({ data: rows });
});

router.put('/crew-calls/:id', validate(updateCrewCallSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this crew call can edit it.');
  if (call.status !== 'OPEN') return res.status(400).json({ error: { code: 'CREW_CALL_CLOSED', message: 'This crew call is closed, so it can\'t be edited.' } });
  const d = req.body as Record<string, any>;
  const start = d.start_date ?? call.start_date;
  const end = d.end_date ?? call.end_date;
  if (start > end) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'The end date can\'t be before the start date.' } });
  const editable = ['title', 'description', 'target_craft_id', 'required_skills', 'required_equipment', 'location_city',
    'location_state', 'radius_km', 'day_rate', 'budget_notes', 'urgency', 'start_date', 'end_date',
    'project_type', 'shift_hours', 'overtime_policy', 'perks', 'production_gear'];
  let changed = 0;
  for (const key of editable) {
    if (d[key] !== undefined) { (call as any)[key] = d[key]; changed++; }
  }
  if (d.screening_questions !== undefined) {
    call.screening_questions = (d.screening_questions as { text: string }[]).map((q, i) => ({ id: `q${i + 1}`, text: q.text }));
    changed++;
  }
  if (changed === 0) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Nothing to change.' } });
  if (d.end_date !== undefined) call.expires_at = new Date(`${d.end_date}T00:00:00Z`).toISOString();
  call.updated_at = nowIso();
  res.json({ data: { ...callWithJoins(call), poster_headshot: null } });
});

router.delete('/crew-calls/:id', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.params.id);
  if (!call) return notFound(res, 'We couldn\'t find that crew call.');
  if (call.poster_id !== user.id) return forbidden(res, 'Only the person who posted this crew call can cancel it.');
  if (call.status !== 'OPEN') return res.status(409).json({ error: { code: 'CREW_CALL_CLOSED', message: 'This crew call is already closed.' } });
  call.status = 'CANCELLED';
  call.updated_at = nowIso();
  demoApplications.filter((a) => a.crew_call_id === call.id && a.status === 'pending').forEach((a) => {
    a.status = 'withdrawn';
    a.responded_at = nowIso();
  });
  res.json({ data: { id: call.id, status: 'CANCELLED' } });
});

// ===== TEAMS =====
function teamMemberRows(teamId: string) {
  return demoTeamMembers
    .filter((m) => m.team_id === teamId && m.status === 'active')
    .map((m) => {
      const u = demoUsers.find((x) => x.id === m.user_id);
      return { ...m, full_name: u?.full_name ?? null, total_raves: u?.total_raves ?? 0, headshot_url: u?.headshot_url ?? null, craft_name: u?.primary_craft ?? null };
    });
}

const demoAcks = new Map<string, Set<string>>(); // message id -> user ids
const gearAlertsToday = new Map<string, number>(); // no Redis in demo mode: a plain per-user counter
function messageRow(m: DemoTeamMessage, viewerId?: string) {
  const acks = demoAcks.get(m.id);
  return {
    ...m, card: m.card ?? null, pinned_at: m.pinned_at ?? null, ack_count: acks?.size ?? 0, acked_by_me: !!viewerId && !!acks?.has(viewerId),
    channel_id: m.channel_id || generalChannelId(m.team_id), sender_name: demoUsers.find((u) => u.id === m.sender_id)?.full_name ?? null,
  };
}
function isActiveMember(teamId: string, userId: string) {
  return demoTeamMembers.some((m) => m.team_id === teamId && m.user_id === userId && m.status === 'active');
}

function addTeamMessage(teamId: string, senderId: string, text: string, type: string, channelId?: string) {
  const msg: DemoTeamMessage = { id: randomUUID(), team_id: teamId, sender_id: senderId, message_text: text, message_type: type, created_at: nowIso(), channel_id: channelId || generalChannelId(teamId) };
  demoTeamMessages.push(msg);
  return msg;
}
/** Same rules as teamService.sendMessage: read-only channels, /callsheet, /wrap, /gear. Answers on res. */
function postDemoMessage(res: Response, user: { id: string; full_name: string }, teamId: string, text: string, channelId?: string) {
  const channel = channelId ? channelsFor(teamId).find((c) => c.id === channelId) : channelsFor(teamId)[0];
  if (!channel) return notFound(res, 'We couldn\'t find that channel.');
  const isOwner = demoTeams.find((t) => t.id === teamId)?.owner_id === user.id;
  if ((channel.kind === 'announcements' || channel.is_readonly) && !isOwner) return forbidden(res, `Only the team owner can post in #${channel.name}.`);
  const bad = (message: string) => res.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
  const m = /^\/(callsheet|wrap|gear)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!m) return void res.status(201).json({ data: messageRow(addTeamMessage(teamId, user.id, text, 'text', channel.id), user.id) });
  const command = m[1].toLowerCase();
  const args = (m[2] || '').trim();
  const others = demoTeamMembers.filter((x) => x.team_id === teamId && x.status === 'active' && x.user_id !== user.id).map((x) => x.user_id);
  const finish = (msg: DemoTeamMessage, card: Record<string, unknown>, pinned = false) => {
    msg.card = card;
    msg.pinned_at = pinned ? nowIso() : null;
    return void res.status(201).json({ data: messageRow(msg, user.id) });
  };
  if (command === 'gear') {
    if (!args) return bad('Say what you need, for example: /gear 2 C-stands and a 4x4 floppy');
    if (args.length > 300) return bad('Keep the gear request under 300 characters.');
    const used = (gearAlertsToday.get(user.id) || 0) + 1;
    if (used > 10) return void res.status(429).json({ error: { code: 'DAILY_LIMIT_REACHED', message: 'You\'ve sent 10 gear alerts today. Try again tomorrow.' } });
    gearAlertsToday.set(user.id, used);
    for (const id of others) notify(id, 'TEAM_GEAR_REQUEST', `Gear needed in #${channel.name}`, args, { teamId, team_id: teamId, channelId: channel.id, type: 'TEAM_GEAR_REQUEST' });
    return finish(addTeamMessage(teamId, user.id, `Gear needed: ${args}`, 'gear_alert', channel.id), { text: args });
  }
  if (!isOwner) return forbidden(res, `Only the team owner can use /${command}.`);
  if (command === 'callsheet') {
    const cs = /^(\d{1,2}):(\d{2})\s+(.+?)(?:\s+@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?))?$/.exec(args);
    const hh = cs ? Number(cs[1]) : -1;
    const mm = cs ? Number(cs[2]) : -1;
    const lat = cs && cs[4] !== undefined ? Number(cs[4]) : null;
    const lng = cs && cs[5] !== undefined ? Number(cs[5]) : null;
    const badPin = lat !== null && (lat < -90 || lat > 90 || (lng as number) < -180 || (lng as number) > 180);
    if (!cs || hh > 23 || mm > 59 || badPin || cs[3].length > 200) {
      return bad('Use /callsheet HH:MM place, optionally ending with @lat,lng. Example: /callsheet 06:30 Film City Gate 2 @19.1663,72.8526');
    }
    const callTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    for (const id of others) notify(id, 'TEAM_CALLSHEET', `Call ${callTime}: ${cs[3]}`, 'Open the call-sheet card and tap Got it.', { teamId, team_id: teamId, channelId: channel.id, type: 'TEAM_CALLSHEET' });
    return finish(addTeamMessage(teamId, user.id, `Call ${callTime} at ${cs[3]}`, 'callsheet_card', channel.id),
      { call_time: callTime, place: cs[3], latitude: lat, longitude: lng, shoot_date: nowIso().slice(0, 10) }, true);
  }
  const wrapped = wrapToday(teamId, user.id);
  return finish(addTeamMessage(teamId, user.id, `Wrapped for ${wrapped.shoot_date}.`, 'wrap_card', channel.id), wrapped);
}

router.get('/teams', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const rows = demoTeams
    .filter((t) => t.status === 'active' && isActiveMember(t.id, user.id))
    .map((t) => {
      const msgs = demoTeamMessages.filter((m) => m.team_id === t.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return {
        ...t,
        my_role: demoTeamMembers.find((m) => m.team_id === t.id && m.user_id === user.id)!.role,
        member_count: String(teamMemberRows(t.id).length),
        last_message: msgs[0]?.message_text ?? null,
        last_message_at: msgs[0]?.created_at ?? null,
      };
    })
    .sort((a, b) => (b.last_message_at || '').localeCompare(a.last_message_at || ''));
  res.json({ data: rows });
});

router.post('/teams', validate(createTeamSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const d = req.body;
  const members = ((d.member_ids || []) as { user_id: string; role: string }[]).filter((m) => m.user_id !== user.id);
  if (members.length > 0) {
    const accepted = d.crew_call_id
      ? demoApplications.filter((a) => a.crew_call_id === d.crew_call_id && a.status === 'accepted').map((a) => a.applicant_id)
      : [];
    if (!d.crew_call_id || members.some((m) => !accepted.includes(m.user_id))) {
      return forbidden(res, 'You can only add people who were accepted on your crew call.');
    }
  }
  const team: DemoTeam = {
    id: randomUUID(), name: d.name, description: d.description || null, owner_id: user.id, crew_call_id: d.crew_call_id || null,
    status: 'active', project_start: d.project_start || null, project_end: d.project_end || null, location: d.location || null, created_at: nowIso(),
  };
  demoTeams.push(team);
  demoTeamMembers.push({ id: randomUUID(), team_id: team.id, user_id: user.id, role: 'Producer / Owner', status: 'active', joined_at: nowIso() });
  for (const m of members) {
    demoTeamMembers.push({ id: randomUUID(), team_id: team.id, user_id: m.user_id, role: m.role, status: 'active', joined_at: nowIso() });
    notify(m.user_id, 'TEAM_FORMED', 'You\'re on a new team', `You're on "${team.name}". Open the team to see who's on it.`, { teamId: team.id, team_id: team.id });
  }
  addTeamMessage(team.id, user.id, `${user.full_name} started the team.`, 'system');
  res.status(201).json({ data: team });
});

router.post('/teams/from-crew-call', validate(createTeamFromCrewCallSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const call = findCall(req.body.crew_call_id);
  if (!call || call.poster_id !== user.id) return notFound(res, 'We couldn\'t find that crew call under your account.');
  if (call.status !== 'OPEN') {
    return res.status(409).json({ error: { code: 'CREW_CALL_CLOSED', message: 'This crew call is no longer open, so a team can\'t be formed from it.' } });
  }
  const name = req.body.team_name || call.title;
  const team: DemoTeam = {
    id: randomUUID(), name, description: call.description, owner_id: user.id, crew_call_id: call.id, status: 'active',
    project_start: call.start_date, project_end: call.end_date, location: call.location_city, created_at: nowIso(),
  };
  demoTeams.push(team);
  demoTeamMembers.push({ id: randomUUID(), team_id: team.id, user_id: user.id, role: 'Producer / Owner', status: 'active', joined_at: nowIso() });
  for (const a of demoApplications.filter((x) => x.crew_call_id === call.id && x.status === 'accepted')) {
    demoTeamMembers.push({ id: randomUUID(), team_id: team.id, user_id: a.applicant_id, role: userCraft(a.applicant_id).craft_name || 'Crew', status: 'active', joined_at: nowIso() });
    notify(a.applicant_id, 'TEAM_FORMED', 'You\'re on a new team', `You're on "${name}". Open the team to see who's on it.`,
      { teamId: team.id, team_id: team.id, crewCallId: call.id, crew_call_id: call.id });
  }
  call.status = 'FILLED';
  call.updated_at = nowIso();
  addTeamMessage(team.id, user.id, `${user.full_name} started the team.`, 'system');
  res.status(201).json({ data: team });
});

router.get('/teams/:teamId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (!isActiveMember(req.params.teamId, user.id)) return forbidden(res, 'You\'re not on this team.');
  const team = demoTeams.find((t) => t.id === req.params.teamId);
  if (!team) return notFound(res, 'We couldn\'t find that team.');
  res.json({ data: { ...team, members: teamMemberRows(team.id) } });
});

router.get('/teams/:teamId/messages', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (!isActiveMember(req.params.teamId, user.id)) return forbidden(res, 'You\'re not on this team.');
  const limit = Math.min(100, parseInt(String(req.query.limit || '50'), 10) || 50);
  const general = generalChannelId(req.params.teamId);
  const channelId = String(req.query.channel_id || general);
  const rows = demoTeamMessages.filter((m) => m.team_id === req.params.teamId && (m.channel_id || general) === channelId).slice(-limit).map((m) => messageRow(m, user.id));
  res.json({ data: rows });
});

router.post('/teams/:teamId/messages', validate(teamMessageSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (!isActiveMember(req.params.teamId, user.id)) return forbidden(res, 'You\'re not on this team.');
  postDemoMessage(res, user, req.params.teamId, req.body.message_text, req.body.channel_id);
});
router.post('/teams/:teamId/messages/:messageId/ack', validate(teamMessageParamsSchema, 'params'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  if (!isActiveMember(req.params.teamId, user.id)) return forbidden(res, 'You\'re not on this team.');
  const msg = demoTeamMessages.find((m) => m.id === req.params.messageId && m.team_id === req.params.teamId && m.message_type === 'callsheet_card');
  if (!msg) return notFound(res, 'We couldn\'t find that call-sheet card.');
  const set = demoAcks.get(msg.id) || new Set<string>();
  set.add(user.id);
  demoAcks.set(msg.id, set);
  res.json({ data: { message_id: msg.id, acked: true, ack_count: set.size } });
});

router.post('/teams/:teamId/members', validate(addTeamMemberSchema, 'body'), (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const team = demoTeams.find((t) => t.id === req.params.teamId);
  if (!team) return notFound(res, 'We couldn\'t find that team.');
  if (team.owner_id !== user.id) return forbidden(res, 'Only the team owner can add people.');
  const person = demoUsers.find((u) => u.id === req.body.user_id);
  if (!person) return notFound(res, 'We couldn\'t find that person.');
  const role = req.body.role || 'Crew';
  const existing = demoTeamMembers.find((m) => m.team_id === team.id && m.user_id === person.id);
  if (existing && existing.status === 'active') {
    return res.status(409).json({ error: { code: 'DUPLICATE', message: 'That person is already on the team.' } });
  }
  if (existing) {
    Object.assign(existing, { status: 'active', role, joined_at: nowIso() });
  } else {
    demoTeamMembers.push({ id: randomUUID(), team_id: team.id, user_id: person.id, role, status: 'active', joined_at: nowIso() });
  }
  notify(person.id, 'TEAM_MEMBER_ADDED', 'You\'ve been added to a team', `You're on "${team.name}". Open the team to see who's on it.`, { teamId: team.id, team_id: team.id });
  addTeamMessage(team.id, user.id, `${person.full_name} joined the team as ${role}`, 'system');
  res.status(201).json({ data: { added: true } });
});

router.delete('/teams/:teamId/members/:userId', (req: Request, res: Response) => {
  const user = requireUser(req, res);
  if (!user) return;
  const team = demoTeams.find((t) => t.id === req.params.teamId);
  if (!team) return notFound(res, 'We couldn\'t find that team.');
  if (user.id !== req.params.userId && team.owner_id !== user.id) return forbidden(res, 'Only the team owner can remove people.');
  const member = demoTeamMembers.find((m) => m.team_id === team.id && m.user_id === req.params.userId && m.status === 'active');
  if (!member) return notFound(res, 'That person isn\'t on the team.');
  member.status = user.id === req.params.userId ? 'left' : 'removed';
  const name = demoUsers.find((u) => u.id === req.params.userId)?.full_name;
  addTeamMessage(team.id, user.id, `${name} ${user.id === req.params.userId ? 'left' : 'was removed from'} the team`, 'system');
  res.json({ data: { removed: true } });
});

import { mountSocialRoutes } from './social';
import { mountPackageRoutes, matchesPackageFilter, packageSummaries } from './packages';
import { demoMediaFor, mountMediaRoutes, seedDemoMedia } from './media';
import { channelsFor, generalChannelId, mountMakeRoutes, teamHasShotDay, wrapToday } from './make';
mountMediaRoutes(router, { requireUser });
mountPackageRoutes(router, { requireUser, notify, calls: () => demoCrewCalls });
mountMakeRoutes(router, {
  requireUser,
  isActiveMember,
  teamOwner: (teamId) => demoTeams.find((t) => t.id === teamId)?.owner_id,
  memberIds: (teamId) => demoTeamMembers.filter((m) => m.team_id === teamId && m.status === 'active').map((m) => m.user_id),
  userName: (userId) => demoUsers.find((u) => u.id === userId)?.full_name ?? null,
  notify,
  messages: () => demoTeamMessages,
  addMessage: addTeamMessage,
  messageRow,
  postMessage: postDemoMessage,
  seedTeam: { id: demoTeams[0].id, ownerId: demoTeams[0].owner_id, memberIds: demoTeamMembers.filter((m) => m.team_id === demoTeams[0].id && m.user_id !== demoTeams[0].owner_id).map((m) => m.user_id) },
});
mountSocialRoutes(router, {
  requireUser,
  isVerified,
  isFollowing: (viewerId, userId) => !!demoFollows.get(viewerId)?.has(userId),
  notify,
  calls: () => demoCrewCalls,
  applicationCount: (callId) => demoApplications.filter((a) => a.crew_call_id === callId).length,
  craftName: (craftId) => craftById(craftId)?.craft_name ?? null,
  consent: (userId) => settingsFor(userId).tracking_consent === true,
});

// ===== SHOWCASE SEED =====
// What a fresh `npm run demo` shows. Director and DOP stay untouched (the parity test and the first-login picker
// use them), and actor@demo.com is left without interests so its first login shows the picker too.
// Verification: studio, editor, sound = verified; colorist = pending; designer = rejected; gaffer, vfx = none.
(function seedShowcase() {
  const byEmail = (e: string) => demoUsers.find((u) => u.email === e)!;
  const slug = (s: string) => demoInterests.find((i) => i.slug === s)!.id;
  const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const verified = [byEmail('studio@demo.com'), byEmail('editor@demo.com'), byEmail('sound@demo.com')];
  verified.forEach((u, i) => demoVerifications.set(u.id, { status: 'verified', verified_at: at(20 + i), reason_code: null }));
  demoVerifications.set(byEmail('colorist@demo.com').id, { status: 'pending', verified_at: null, reason_code: null });
  demoVerifications.set(byEmail('designer@demo.com').id, { status: 'rejected', verified_at: null, reason_code: 'stub_rejected' });

  const picks: Record<string, string[]> = {
    'studio@demo.com': ['topic-budgeting', 'genre-ad-film', 'genre-web-series'],
    'editor@demo.com': ['topic-colour-and-grade', 'genre-documentary', 'topic-showreels'],
    'sound@demo.com': ['topic-sound-design', 'genre-short-film', 'genre-indie'],
    'colorist@demo.com': ['topic-colour-and-grade', 'genre-drama', 'topic-festivals'],
    'gaffer@demo.com': ['topic-lighting', 'genre-music-video', 'genre-ad-film'],
    'designer@demo.com': ['genre-drama', 'topic-regional-cinema', 'genre-horror'],
    'vfx@demo.com': ['genre-thriller', 'topic-behind-the-scenes', 'genre-animation'],
  };
  const themes: Record<string, string> = { 'studio@demo.com': 'dark', 'editor@demo.com': 'light', 'sound@demo.com': 'dark' };
  for (const [email, tags] of Object.entries(picks)) {
    const u = byEmail(email);
    const craft = demoCrafts.find((c) => c.craft_name === u.primary_craft);
    demoUserInterests.set(u.id, [...(craft ? [craft.id] : []), ...tags.map(slug)]);
    const s = settingsFor(u.id);
    s.interests_completed_at = at(30);
    if (themes[email]) s.theme = themes[email];
    s.intent = email === 'studio@demo.com' ? 'hire' : 'both';
  }

  // Follows (the Following tab for editor@demo.com and sound@demo.com).
  const follow = (who: string, whom: string[]) => demoFollows.set(byEmail(who).id, new Set(whom.map((e) => byEmail(e).id)));
  follow('editor@demo.com', ['dop@demo.com', 'studio@demo.com', 'sound@demo.com']);
  follow('sound@demo.com', ['editor@demo.com', 'studio@demo.com', 'gaffer@demo.com']);
  follow('studio@demo.com', ['dop@demo.com', 'sound@demo.com']);

  // Links on three profiles.
  const link = (email: string, items: [string, string][]) => demoLinks.set(byEmail(email).id, items.map(([label, url], position) => {
    const c = classifyLink(url)!;
    return { id: randomUUID(), label, url: c.url, platform: c.platform, position };
  }));
  link('dop@demo.com', [['IMDb', 'https://www.imdb.com/name/sample-priya-nair/'], ['Showreel', 'https://www.youtube.com/@priyanair-dop'], ['Instagram', 'https://www.instagram.com/priyanair.dop']]);
  link('sound@demo.com', [['Sound reel', 'https://vimeo.com/kavyareddysound'], ['Instagram', 'https://www.instagram.com/kavya.sound']]);
  link('studio@demo.com', [['Company site', 'https://example.com/lantern-reel-films'], ['YouTube', 'https://www.youtube.com/@lanternreelfilms']]);

  // Profile media: full sets for three people, partial for two, so both the filled and the empty slot states show.
  for (const email of ['dop@demo.com', 'sound@demo.com', 'studio@demo.com']) seedDemoMedia(byEmail(email).id, byEmail(email).full_name);
  seedDemoMedia(byEmail('editor@demo.com').id, byEmail('editor@demo.com').full_name, 2, false);
  seedDemoMedia(byEmail('gaffer@demo.com').id, byEmail('gaffer@demo.com').full_name, 3, false);
})();

export default router;


