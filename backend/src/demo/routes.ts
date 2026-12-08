/**
 * Demo mode routes — serves in-memory mock data when DEMO_MODE=true
 * or when PostgreSQL is unavailable.
 * Provides a fully working API for testing frontends without any external services.
 */

import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config';
import {
  demoUsers,
  demoCrafts,
  demoJobs,
  demoComments,
  demoNotifications,
  demoChatRooms,
  demoChatMessages,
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
    id: `demo-${Date.now()}`,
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
  res.status(201).json({ data: { user: { id: newUser.id, email, full_name, account_tier: 0, total_raves: 0 }, ...tokens } });
});

router.post('/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body;
  const user = demoUsers.find((u) => u.email === email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'That email and password don\'t match. Check both and try again.' } });
  }

  const tokens = generateTokens(user);
  const { password_hash, ...safeUser } = user;
  res.json({ data: { user: safeUser, ...tokens } });
});

router.post('/auth/refresh', (req: Request, res: Response) => {
  const { refresh_token } = req.body;
  const userId = refresh_token?.replace('demo-refresh-', '');
  const user = demoUsers.find((u) => u.id === userId);
  if (!user) return res.status(401).json({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'Your session is no longer valid. Log in again.' } });

  const tokens = generateTokens(user);
  const { password_hash, ...safeUser } = user;
  res.json({ data: { user: safeUser, ...tokens } });
});

router.get('/auth/me', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  const { password_hash, ...safeUser } = user;
  res.json({ data: safeUser });
});

router.post('/auth/logout', (_req: Request, res: Response) => {
  res.json({ data: { message: 'Logged out' } });
});

router.post('/auth/change-password', (req: Request, res: Response) => {
  res.json({ data: { message: 'Password changed' } });
});

// ===== RAVES =====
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
  res.status(201).json({ data: { id: `rave-${Date.now()}`, giver_id: user.id, receiver_id: req.params.receiverId, context: req.body.context || 'Portfolio Appreciation', created_at: new Date().toISOString() } });
});

router.delete('/raves/:receiverId', (req: Request, res: Response) => {
  res.json({ data: { revoked: true } });
});

router.get('/raves/check/:receiverId', (req: Request, res: Response) => {
  res.json({ data: { hasRaved: false } });
});

router.get('/raves/user/:userId', (req: Request, res: Response) => {
  const user = demoUsers.find((u) => u.id === req.params.userId);
  res.json({ data: { data: [], pagination: { page: 1, limit: 20, total: user?.total_raves || 0, totalPages: 1 } } });
});

// ===== JOBS =====
router.get('/jobs', (req: Request, res: Response) => {
  let jobs = [...demoJobs];
  if (req.query.status) jobs = jobs.filter((j) => j.status === req.query.status);
  res.json({ data: { data: jobs, pagination: { page: 1, limit: 20, total: jobs.length, totalPages: 1 } } });
});

router.get('/jobs/:jobId', (req: Request, res: Response) => {
  const job = demoJobs.find((j) => j.id === req.params.jobId);
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This job was closed or removed.' } });
  res.json({ data: job });
});

router.post('/jobs', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  if (user.account_tier === 0 && user.total_raves < 5) {
    return res.status(403).json({ error: { code: 'INSUFFICIENT_RAVES', message: 'You need 5 Raves to post a job. Collect Raves on your work, or upgrade to Pro.' } });
  }

  const newJob = { id: `job-${Date.now()}`, poster_id: user.id, poster_name: user.full_name, poster_raves: user.total_raves, ...req.body, status: 'OPEN', comment_count: 0, created_at: new Date().toISOString() };
  demoJobs.push(newJob as any);
  res.status(201).json({ data: newJob });
});

router.patch('/jobs/:jobId', (req: Request, res: Response) => {
  const job = demoJobs.find((j) => j.id === req.params.jobId);
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This job was closed or removed.' } });
  Object.assign(job, req.body);
  res.json({ data: job });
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

router.put('/location/live', (req: Request, res: Response) => {
  res.json({ data: { latitude: req.body.latitude, longitude: req.body.longitude, last_updated_at: new Date().toISOString() } });
});

router.delete('/location/live', (_req: Request, res: Response) => {
  res.json({ data: { cleared: true } });
});

router.get('/location/me', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.json({ data: { home_city: user.home_city, home_state: user.home_state, home_country: 'India', latitude: 19.076, longitude: 72.877 } });
});

router.get('/location/nearby', (req: Request, res: Response) => {
  const nearby = demoUsers.slice(0, 3).map((u, i) => ({
    id: u.id, full_name: u.full_name, total_raves: u.total_raves, craft_name: u.primary_craft, home_city: u.home_city, home_state: u.home_state, distance_km: (i + 1) * 3.5,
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
router.get('/profiles/:userId', (req: Request, res: Response) => {
  const user = demoUsers.find((u) => u.id === req.params.userId);
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'We couldn\'t find that profile.' } });
  const { password_hash, ...safeUser } = user;
  res.json({ data: { ...safeUser, portfolio_urls: [], secondary_craft: null } });
});

router.put('/profiles/me', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  const { password_hash, ...safeUser } = user;
  res.json({ data: { ...safeUser, ...req.body } });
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
router.get('/notifications', (req: Request, res: Response) => {
  res.json({ data: { data: demoNotifications, pagination: { page: 1, limit: 20, total: demoNotifications.length, totalPages: 1 } } });
});

router.post('/notifications/token', (req: Request, res: Response) => {
  res.json({ data: { id: 'demo-token', token: req.body.token, platform: req.body.platform || 'android', updated_at: new Date().toISOString() } });
});

router.delete('/notifications/token', (_req: Request, res: Response) => {
  res.json({ data: { removed: true } });
});

router.get('/notifications/unread-count', (_req: Request, res: Response) => {
  const count = demoNotifications.filter((n) => !n.read_at).length;
  res.json({ data: { unread_count: count } });
});

router.patch('/notifications/:id/read', (req: Request, res: Response) => {
  const notif = demoNotifications.find((n) => n.id === req.params.id);
  if (notif) (notif as any).read_at = new Date().toISOString();
  res.json({ data: { read: true } });
});

router.post('/notifications/read-all', (_req: Request, res: Response) => {
  demoNotifications.forEach((n) => { (n as any).read_at = new Date().toISOString(); });
  res.json({ data: { success: true } });
});

// ===== UPLOAD (mock) =====
router.post('/upload/headshot', (_req: Request, res: Response) => {
  res.json({ data: { url: '/uploads/demo-headshot.jpg', filename: 'demo-headshot.jpg', size: 102400, mimetype: 'image/jpeg' } });
});

router.post('/upload/portfolio', (_req: Request, res: Response) => {
  res.json({ data: { urls: ['/uploads/demo-portfolio-1.jpg'], count: 1 } });
});

// ===== CREW CALLS =====
const demoCrewCalls = [
  {
    id: 'cc-1111',
    poster_id: demoUsers[2].id,
    poster_name: 'Lantern Reel Films',
    poster_raves: 25,
    title: 'Gaffer with ARRI SkyPanel S60 kit, tomorrow in Andheri',
    description: 'Ad film shoot tomorrow at a studio in Andheri East. We need a gaffer who owns an ARRI SkyPanel S60 kit and can run DMX. 12-hour day, call time 7am.',
    target_craft_id: 5,
    target_craft: 'Gaffer',
    department: 'Camera',
    required_skills: ['Lighting Design', 'DMX Programming', 'Studio Lighting'],
    required_equipment: ['ARRI SkyPanel S60', 'DMX Controller'],
    start_date: '2026-08-07',
    end_date: '2026-08-07',
    location_city: 'Mumbai',
    location_state: 'Maharashtra',
    radius_km: 30,
    day_rate: '8000 INR',
    urgency: 'urgent',
    status: 'OPEN',
    application_count: 2,
    created_at: new Date('2026-08-05').toISOString(),
  },
  {
    id: 'cc-2222',
    poster_id: demoUsers[0].id,
    poster_name: 'Arun Sharma',
    poster_raves: 8,
    title: 'Licensed drone operator, 3-day music video near Lonavala',
    description: 'Music video in the Western Ghats, three days. We need a licensed drone pilot with a DJI Mavic 3 or Inspire 2, comfortable on hill terrain. Bring spare batteries and ND filters.',
    target_craft_id: 4,
    target_craft: 'Camera Operator',
    department: 'Camera',
    required_skills: ['Drone Piloting', 'Aerial Cinematography', 'Licensed Pilot'],
    required_equipment: ['DJI Mavic 3', 'ND Filters'],
    start_date: '2026-08-15',
    end_date: '2026-08-17',
    location_city: 'Pune',
    location_state: 'Maharashtra',
    radius_km: 100,
    day_rate: '12000 INR',
    urgency: 'normal',
    status: 'OPEN',
    application_count: 5,
    created_at: new Date('2026-08-01').toISOString(),
  },
  {
    id: 'cc-3333',
    poster_id: demoUsers[2].id,
    poster_name: 'Lantern Reel Films',
    poster_raves: 25,
    title: 'Sound mixer for a 4-week feature shoot from 15 September',
    description: 'Dialogue-heavy drama shooting in Mumbai. We need a sync sound mixer with their own Sound Devices 833 or Zoom F8n kit, and a boom op if you work with one.',
    target_craft_id: 9,
    target_craft: 'Sound Mixer',
    department: 'Sound',
    required_skills: ['Location Sound', 'Dialogue Recording', 'Boom Operation'],
    required_equipment: ['Sound Devices 833', 'Sennheiser MKH 416', 'Wireless Lavs'],
    start_date: '2026-09-15',
    end_date: '2026-10-12',
    location_city: 'Mumbai',
    location_state: 'Maharashtra',
    radius_km: 50,
    day_rate: '10000 INR',
    urgency: 'planned',
    status: 'OPEN',
    application_count: 3,
    created_at: new Date('2026-07-28').toISOString(),
  },
];

const demoTeams = [
  {
    id: 'team-1111',
    name: 'Sunrise Road: crew',
    description: 'Core crew for Sunrise Road, a Mumbai feature shooting 1 September to 15 October.',
    my_role: 'Cinematographer',
    member_count: 4,
    last_message: 'Recce tomorrow, 7am at the Film City gate.',
    last_message_at: new Date('2026-08-05T18:00:00').toISOString(),
    project_start: '2026-09-01',
    project_end: '2026-10-15',
    location: 'Mumbai',
    status: 'active',
  },
];

const demoTeamMembers = [
  { user_id: demoUsers[2].id, full_name: 'Lantern Reel Films', role: 'Producer / Owner', craft_name: 'Producer', total_raves: 25 },
  { user_id: demoUsers[1].id, full_name: 'Priya Nair', role: 'Cinematographer', craft_name: 'Cinematographer', total_raves: 15 },
  { user_id: demoUsers[0].id, full_name: 'Arun Sharma', role: 'Director', craft_name: 'Director', total_raves: 8 },
  { user_id: demoUsers[3].id, full_name: 'Rahul Verma', role: 'Editor', craft_name: 'Editor', total_raves: 3 },
];

const demoTeamMessages = [
  { id: 'tm-1', team_id: 'team-1111', sender_id: demoUsers[2].id, sender_name: 'Lantern Reel Films', message_text: 'Lantern Reel Films started the team.', message_type: 'system', created_at: new Date('2026-08-01T10:00:00').toISOString() },
  { id: 'tm-2', team_id: 'team-1111', sender_id: demoUsers[2].id, sender_name: 'Lantern Reel Films', message_text: 'Call sheet for the first week goes out Friday. Please confirm your dates by Thursday.', message_type: 'text', created_at: new Date('2026-08-01T10:05:00').toISOString() },
  { id: 'tm-3', team_id: 'team-1111', sender_id: demoUsers[1].id, sender_name: 'Priya Nair', message_text: 'Thanks. Is there a location recce before the shoot starts?', message_type: 'text', created_at: new Date('2026-08-01T11:30:00').toISOString() },
  { id: 'tm-4', team_id: 'team-1111', sender_id: demoUsers[0].id, sender_name: 'Arun Sharma', message_text: 'Yes, this Saturday. I\'ll drop the location pins here tonight.', message_type: 'text', created_at: new Date('2026-08-02T09:00:00').toISOString() },
  { id: 'tm-5', team_id: 'team-1111', sender_id: demoUsers[2].id, sender_name: 'Lantern Reel Films', message_text: 'Recce tomorrow, 7am at the Film City gate.', message_type: 'text', created_at: new Date('2026-08-05T18:00:00').toISOString() },
];

router.get('/crew-calls', (req: Request, res: Response) => {
  let calls = [...demoCrewCalls];
  if (req.query.urgency) calls = calls.filter((c) => c.urgency === req.query.urgency);
  calls.sort((a, b) => (a.urgency === 'urgent' ? -1 : 1) - (b.urgency === 'urgent' ? -1 : 1));
  res.json({ data: { data: calls, pagination: { page: 1, limit: 20, total: calls.length, totalPages: 1 } } });
});

router.get('/crew-calls/my/applications', (req: Request, res: Response) => {
  res.json({ data: [] });
});

router.get('/crew-calls/profile/skills', (req: Request, res: Response) => {
  res.json({ data: [
    { id: 's1', skill_name: 'Natural Light', category: 'technical' },
    { id: 's2', skill_name: 'Steadicam', category: 'technical' },
    { id: 's3', skill_name: 'Color Grading', category: 'software' },
  ] });
});

router.get('/crew-calls/profile/equipment', (req: Request, res: Response) => {
  res.json({ data: [
    { id: 'e1', equipment_name: 'RED Komodo', brand: 'RED', category: 'camera', owns: true },
    { id: 'e2', equipment_name: 'DJI Ronin RS3 Pro', brand: 'DJI', category: 'grip', owns: true },
  ] });
});

router.get('/crew-calls/profile/availability', (req: Request, res: Response) => {
  res.json({ data: [
    { id: 'a1', available_from: '2026-08-10', available_to: '2026-09-30', status: 'available', day_rate: '8000 INR' },
  ] });
});

router.post('/crew-calls/profile/skills', (req: Request, res: Response) => {
  res.status(201).json({ data: { id: `s-${Date.now()}`, ...req.body, created_at: new Date().toISOString() } });
});

router.post('/crew-calls/profile/equipment', (req: Request, res: Response) => {
  res.status(201).json({ data: { id: `e-${Date.now()}`, ...req.body, created_at: new Date().toISOString() } });
});

router.post('/crew-calls/profile/availability', (req: Request, res: Response) => {
  res.status(201).json({ data: { id: `a-${Date.now()}`, ...req.body, created_at: new Date().toISOString() } });
});

router.delete('/crew-calls/profile/skills/:id', (_req: Request, res: Response) => {
  res.json({ data: { removed: true } });
});

router.delete('/crew-calls/profile/equipment/:id', (_req: Request, res: Response) => {
  res.json({ data: { removed: true } });
});

router.get('/crew-calls/:id', (req: Request, res: Response) => {
  const call = demoCrewCalls.find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'We couldn\'t find that crew call.' } });
  res.json({ data: { ...call, poster_headshot: null } });
});

router.post('/crew-calls/:id/apply', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.status(201).json({ data: { id: `app-${Date.now()}`, crew_call_id: req.params.id, applicant_id: user.id, day_rate: req.body.day_rate, note: req.body.note, status: 'pending', applied_at: new Date().toISOString() } });
});

router.get('/crew-calls/:id/applications', (req: Request, res: Response) => {
  res.json({ data: [
    { id: 'app-1', applicant_id: demoUsers[1].id, full_name: 'Priya Nair', total_raves: 15, craft_name: 'Cinematographer', home_city: 'Chennai', day_rate: '10000 INR', note: 'I have the exact gear needed.', status: 'pending', applied_at: new Date('2026-08-05').toISOString() },
  ] });
});

router.patch('/crew-calls/applications/:appId', (req: Request, res: Response) => {
  res.json({ data: { status: req.body.accept ? 'accepted' : 'rejected' } });
});

router.post('/crew-calls', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.status(201).json({ data: { id: `cc-${Date.now()}`, poster_id: user.id, ...req.body, status: 'OPEN', application_count: 0, created_at: new Date().toISOString() } });
});

// ===== TEAMS =====
router.get('/teams', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.json({ data: demoTeams });
});

router.get('/teams/:teamId', (req: Request, res: Response) => {
  const team = demoTeams[0];
  res.json({ data: { ...team, members: demoTeamMembers } });
});

router.get('/teams/:teamId/messages', (req: Request, res: Response) => {
  res.json({ data: demoTeamMessages });
});

router.post('/teams/:teamId/messages', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  const msg = { id: `tm-${Date.now()}`, team_id: req.params.teamId, sender_id: user.id, sender_name: user.full_name, message_text: req.body.message_text, message_type: 'text', created_at: new Date().toISOString() };
  demoTeamMessages.push(msg);
  res.status(201).json({ data: msg });
});

router.post('/teams', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.status(201).json({ data: { id: `team-${Date.now()}`, owner_id: user.id, ...req.body, status: 'active', created_at: new Date().toISOString() } });
});

router.post('/teams/from-crew-call', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } });
  res.status(201).json({ data: { id: `team-${Date.now()}`, owner_id: user.id, name: req.body.team_name, crew_call_id: req.body.crew_call_id, status: 'active', created_at: new Date().toISOString() } });
});

router.post('/teams/:teamId/members', (req: Request, res: Response) => {
  res.status(201).json({ data: { added: true } });
});

router.delete('/teams/:teamId/members/:userId', (_req: Request, res: Response) => {
  res.json({ data: { removed: true } });
});

export default router;
