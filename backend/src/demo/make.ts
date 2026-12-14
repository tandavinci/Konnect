/**
 * Demo mode: Make (channels, tasks, shoot days, call sheets, scheduled calls, .ics).
 * In memory, stateful until restart. Files are not available in demo mode (they need the private bucket)
 * and Google Calendar is reported as not configured. Response shapes match the real API;
 * backend/test/demo-parity.test.ts compares them.
 */
import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { validate } from '../middleware/validate';
import {
  callSheetSchema, callsQuery, createCallSchema, createChannelSchema, createShootDaySchema, createTaskSchema,
  fileCompleteSchema, fileInitSchema, filesQuery, messagesQuery, tasksQuery, teamDayParams, teamItemParams, teamParams,
  updateCallSchema, updateShootDaySchema, updateTaskSchema,
} from '../validators/make.validators';
import { teamMessageSchema } from '../validators/team.validators';
import { buildIcs, googleTemplateUrl, providerForUrl } from '../utils/ics';

interface Channel { id: string; team_id: string; slug: string; name: string; kind: string; is_readonly: boolean; allowed_departments: string[]; archived_at: string | null; created_at: string }
interface Day { id: string; team_id: string; shoot_date: string; title: string; call_time: string | null; wrap_time: string | null; location_name: string | null; address: string | null; notes: string | null; status: string; wrapped_at: string | null; created_by: string; created_at: string; updated_at: string }
interface Sheet { id: string; shoot_day_id: string; team_id: string; general_call_time: string | null; hospital_name: string | null; hospital_address: string | null; emergency_contact: string | null; weather_note: string | null; scenes: unknown[]; notes: string | null; status: string; version: number; published_at: string | null; created_at: string; updated_at: string; entries: any[] }
interface Call { id: string; team_id: string; title: string; starts_at: string; duration_min: number; join_url: string; provider: string; notes: string | null; status: string; ics_uid: string; sequence: number; created_by: string; created_at: string; updated_at: string }

const channels: Channel[] = [];
const tasks: any[] = [];
const days: Day[] = [];
const sheets: Sheet[] = [];
const calls: Call[] = [];
const reads = new Map<string, string>(); // `${channelId}:${userId}` -> iso
const seeded = new Set<string>();

const nowIso = () => new Date().toISOString();
/** A date n days from today as YYYY-MM-DD, so the seeded schedule is never in the past. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const time = (t?: string | null) => (t ? (t.length === 5 ? `${t}:00` : t) : null);

export function channelsFor(teamId: string): Channel[] {
  if (!channels.some((c) => c.team_id === teamId)) {
    const starter: Array<[string, string, string, string[]]> = [
      ['general', 'general', 'general', []],
      ['announcements', 'general-announcements', 'announcements', []],
      ['call-sheets-and-locations', 'call-sheets-and-locations', 'department', []],
      ['camera-and-lighting', 'camera-and-lighting', 'department', ['Camera']],
      ['sound-and-art', 'sound-and-art', 'department', ['Sound', 'Art']],
      ['dailies-and-files', 'dailies-and-files', 'department', []],
    ];
    for (const [slug, name, kind, depts] of starter) {
      channels.push({ id: randomUUID(), team_id: teamId, slug, name, kind, is_readonly: kind === 'announcements', allowed_departments: depts, archived_at: null, created_at: nowIso() });
    }
  }
  return channels.filter((c) => c.team_id === teamId);
}
/** Mark today's shoot day shot, creating it when the team has none (what /wrap does). */
export function wrapToday(teamId: string, userId: string): { shoot_day_id: string; shoot_date: string } {
  const today = nowIso().slice(0, 10);
  const open = days.filter((d) => d.team_id === teamId && d.shoot_date === today && d.status !== 'cancelled');
  if (open.length === 0) {
    days.push({ id: randomUUID(), team_id: teamId, shoot_date: today, title: 'Shoot day', call_time: null, wrap_time: null, location_name: null, address: null, notes: null, status: 'shot', wrapped_at: nowIso(), created_by: userId, created_at: nowIso(), updated_at: nowIso() });
    return { shoot_day_id: days[days.length - 1].id, shoot_date: today };
  }
  for (const d of open) { d.status = 'shot'; d.wrapped_at = nowIso(); d.updated_at = nowIso(); }
  return { shoot_day_id: open[0].id, shoot_date: today };
}
/** True when the team has a shoot day marked shot (by /wrap or by hand). Drives Verified Shoot Raves. */
export const teamHasShotDay = (teamId: string) => days.some((d) => d.team_id === teamId && d.status === 'shot');
export const generalChannelId = (teamId: string) => channelsFor(teamId).find((c) => c.kind === 'general')!.id;

export interface MakeCtx {
  requireUser: (req: Request, res: Response) => any;
  isActiveMember: (teamId: string, userId: string) => boolean;
  teamOwner: (teamId: string) => string | undefined;
  memberIds: (teamId: string) => string[];
  userName: (userId: string) => string | null;
  notify: (userId: string, type: string, title: string, body: string, data: Record<string, unknown>) => void;
  messages: () => Array<{ id: string; team_id: string; sender_id: string; message_text: string; message_type: string; created_at: string; channel_id?: string }>;
  addMessage: (teamId: string, senderId: string, text: string, type: string, channelId?: string) => any;
  messageRow: (m: any, viewerId?: string) => any;
  /** Send a message with read-only and slash-command rules; answers on res. */
  postMessage: (res: Response, user: any, teamId: string, text: string, channelId?: string) => void;
  /** Sample data for the seeded demo team. */
  seedTeam: { id: string; ownerId: string; memberIds: string[] };
}

export function mountMakeRoutes(router: Router, ctx: MakeCtx) {
  const err = (res: Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
  const notMember = (res: Response) => err(res, 403, 'FORBIDDEN', 'You\'re not on this team.');
  const find = <T extends { id: string; team_id: string }>(list: T[], teamId: string, id: string) => list.find((x) => x.id === id && x.team_id === teamId);

  function seed() {
    const s = ctx.seedTeam;
    if (seeded.has(s.id)) return;
    seeded.add(s.id);
    channelsFor(s.id);
    const d1: Day = { id: randomUUID(), team_id: s.id, shoot_date: inDays(6), title: 'Day 1: Film City, interiors', call_time: '06:30:00', wrap_time: '19:00:00', location_name: 'Film City, Stage 3', address: 'Goregaon East, Mumbai', notes: 'Unit lunch at 13:00.', status: 'planned', wrapped_at: null, created_by: s.ownerId, created_at: nowIso(), updated_at: nowIso() };
    const d2: Day = { ...d1, id: randomUUID(), shoot_date: inDays(7), title: 'Day 2: Marine Drive, dawn', call_time: '04:30:00', wrap_time: '12:00:00', location_name: 'Marine Drive', address: 'Mumbai', notes: null };
    days.push(d1, d2);
    sheets.push({
      id: randomUUID(), shoot_day_id: d1.id, team_id: s.id, general_call_time: '06:30:00', hospital_name: 'Kokilaben Hospital', hospital_address: 'Andheri West, Mumbai',
      emergency_contact: 'Production desk 98200 00000', weather_note: 'Clear, 31 C. No rain expected.',
      scenes: [{ scene_no: '1', set: 'Living room, day', pages: '2 1/8', notes: 'Two-hander' }, { scene_no: '4', set: 'Kitchen, day', pages: '1' }],
      notes: 'Park in the Stage 3 lot.', status: 'published', version: 1, published_at: nowIso(), created_at: nowIso(), updated_at: nowIso(),
      entries: s.memberIds.map((id, i) => ({ id: randomUUID(), user_id: id, display_name: ctx.userName(id) || 'Crew', role: null, call_time: i === 0 ? '06:00:00' : '06:30:00', notes: null })),
    });
    const t = (title: string, status: string, assignee: string | null, priority = 'normal', due: string | null = null) => tasks.push({
      id: randomUUID(), team_id: s.id, channel_id: null, title, description: null, status, priority, assignee_id: assignee, due_date: due, shoot_day_id: null,
      position: tasks.length + 1, created_by: s.ownerId, created_at: nowIso(), updated_at: nowIso(), assignee_name: assignee ? ctx.userName(assignee) : null,
    });
    t('Lock the Film City permit', 'done', s.ownerId, 'high');
    t('Confirm lens kit with the rental house', 'doing', s.memberIds[0] || null, 'high', inDays(3));
    t('Share location pins for the recce', 'todo', s.memberIds[1] || null);
    t('Cast the neighbour role', 'blocked', s.ownerId, 'normal', inDays(5));
    calls.push({
      id: randomUUID(), team_id: s.id, title: 'Pre-pro check-in', starts_at: `${inDays(2)}T11:30:00.000Z`, duration_min: 30,
      join_url: 'https://meet.google.com/abc-defg-hij', provider: 'google_meet', notes: 'Locations, call times and the lens list.',
      status: 'scheduled', ics_uid: `${randomUUID()}@konnect`, sequence: 0, created_by: s.ownerId, created_at: nowIso(), updated_at: nowIso(),
    });
  }

  /** Every route: signed-in, active member. Returns the user or null after answering. */
  function member(req: Request, res: Response) {
    const user = ctx.requireUser(req, res);
    if (!user) return null;
    seed();
    if (!ctx.isActiveMember(req.params.teamId, user.id)) { notMember(res); return null; }
    return user;
  }
  const owner = (req: Request, res: Response, message: string) => {
    const user = member(req, res);
    if (!user) return null;
    if (ctx.teamOwner(req.params.teamId) !== user.id) { err(res, 403, 'FORBIDDEN', message); return null; }
    return user;
  };
  const others = (teamId: string, userId: string) => ctx.memberIds(teamId).filter((id) => id !== userId);
  const T = '/make/teams/:teamId';
  const tp = validate(teamParams, 'params');
  const ip = validate(teamItemParams, 'params');

  // Channels and messages
  router.get(`${T}/channels`, tp, (req, res) => {
    const user = member(req, res); if (!user) return;
    const teamId = req.params.teamId;
    res.json({ data: channelsFor(teamId).filter((c) => !c.archived_at).map((c) => ({
      ...c,
      unread_count: ctx.messages().filter((m) => m.team_id === teamId && (m.channel_id || generalChannelId(teamId)) === c.id && m.sender_id !== user.id && m.message_type !== 'system'
        && m.created_at > (reads.get(`${c.id}:${user.id}`) || '')).length,
    })) });
  });
  router.post(`${T}/channels`, tp, validate(createChannelSchema), (req, res) => {
    const user = owner(req, res, 'Only the team owner can create channels.'); if (!user) return;
    const slug = String(req.body.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (channelsFor(req.params.teamId).some((c) => c.slug === slug)) return err(res, 409, 'DUPLICATE', 'A channel with that name already exists.');
    const c: Channel = { id: randomUUID(), team_id: req.params.teamId, slug, name: slug, kind: 'custom', is_readonly: false, allowed_departments: [], archived_at: null, created_at: nowIso() };
    channels.push(c);
    res.status(201).json({ data: { ...c, unread_count: 0 } });
  });
  router.post(`${T}/channels/:id/read`, ip, (req, res) => {
    const user = member(req, res); if (!user) return;
    const c = find(channelsFor(req.params.teamId), req.params.teamId, req.params.id);
    if (!c) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that channel.');
    reads.set(`${c.id}:${user.id}`, nowIso());
    res.json({ data: { read: true } });
  });
  router.get(`${T}/messages`, tp, validate(messagesQuery, 'query'), (req, res) => {
    const user = member(req, res); if (!user) return;
    const teamId = req.params.teamId;
    const channelId = (req.query.channel_id as string) || generalChannelId(teamId);
    if (!find(channelsFor(teamId), teamId, channelId)) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that channel.');
    const limit = Math.min(100, parseInt(String(req.query.limit || '50'), 10) || 50);
    res.json({ data: ctx.messages().filter((m) => m.team_id === teamId && (m.channel_id || generalChannelId(teamId)) === channelId).slice(-limit).map((m) => ctx.messageRow(m, user.id)) });
  });
  router.post(`${T}/messages`, tp, validate(teamMessageSchema), (req, res) => {
    const user = member(req, res); if (!user) return;
    const teamId = req.params.teamId;
    ctx.postMessage(res, user, teamId, req.body.message_text, req.body.channel_id);
  });

  // Tasks
  router.get(`${T}/tasks`, tp, validate(tasksQuery, 'query'), (req, res) => {
    const user = member(req, res); if (!user) return;
    const q = req.query as { status?: string; assignee_id?: string; mine?: string };
    res.json({ data: tasks.filter((t) => t.team_id === req.params.teamId && (!q.status || t.status === q.status)
      && (q.mine === 'true' ? t.assignee_id === user.id : !q.assignee_id || t.assignee_id === q.assignee_id)).sort((a, b) => a.position - b.position) });
  });
  router.post(`${T}/tasks`, tp, validate(createTaskSchema), (req, res) => {
    const user = member(req, res); if (!user) return;
    const d = req.body;
    if (d.assignee_id && !ctx.isActiveMember(req.params.teamId, d.assignee_id)) return err(res, 400, 'VALIDATION_ERROR', 'You can only assign a task to someone on this team.');
    const task = {
      id: randomUUID(), team_id: req.params.teamId, channel_id: d.channel_id || null, title: d.title, description: d.description || null, status: d.status || 'todo',
      priority: d.priority || 'normal', assignee_id: d.assignee_id || null, due_date: d.due_date || null, shoot_day_id: d.shoot_day_id || null,
      position: tasks.filter((t) => t.team_id === req.params.teamId).length + 1, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
      assignee_name: d.assignee_id ? ctx.userName(d.assignee_id) : null,
    };
    tasks.push(task);
    if (task.assignee_id && task.assignee_id !== user.id) ctx.notify(task.assignee_id, 'MAKE_TASK_ASSIGNED', `${user.full_name} gave you a task`, task.title, { teamId: task.team_id, team_id: task.team_id, taskId: task.id });
    res.status(201).json({ data: task });
  });
  router.patch(`${T}/tasks/:id`, ip, validate(updateTaskSchema), (req, res) => {
    const user = member(req, res); if (!user) return;
    const task = find(tasks, req.params.teamId, req.params.id);
    if (!task) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that task.');
    if (ctx.teamOwner(req.params.teamId) !== user.id && task.created_by !== user.id && task.assignee_id !== user.id) {
      return err(res, 403, 'FORBIDDEN', 'Only the owner, the person who made the task, or its assignee can change it.');
    }
    const d = req.body;
    if (d.assignee_id && !ctx.isActiveMember(req.params.teamId, d.assignee_id)) return err(res, 400, 'VALIDATION_ERROR', 'You can only assign a task to someone on this team.');
    const reassigned = d.assignee_id && d.assignee_id !== task.assignee_id && d.assignee_id !== user.id;
    Object.assign(task, d, { updated_at: nowIso() });
    task.assignee_name = task.assignee_id ? ctx.userName(task.assignee_id) : null;
    if (reassigned) ctx.notify(task.assignee_id, 'MAKE_TASK_ASSIGNED', `${user.full_name} gave you a task`, task.title, { teamId: task.team_id, team_id: task.team_id, taskId: task.id });
    res.json({ data: task });
  });
  router.delete(`${T}/tasks/:id`, ip, (req, res) => {
    const user = member(req, res); if (!user) return;
    const i = tasks.findIndex((t) => t.id === req.params.id && t.team_id === req.params.teamId);
    if (i < 0) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that task.');
    if (ctx.teamOwner(req.params.teamId) !== user.id && tasks[i].created_by !== user.id) return err(res, 403, 'FORBIDDEN', 'Only the owner or the person who made the task can delete it.');
    tasks.splice(i, 1);
    res.json({ data: { deleted: true } });
  });

  // Shoot days and call sheets
  const sheetVisible = (s: Sheet | undefined, userId: string, teamId: string) => !!s && (s.status === 'published' || ctx.teamOwner(teamId) === userId);
  router.get(`${T}/shoot-days`, tp, (req, res) => {
    const user = member(req, res); if (!user) return;
    res.json({ data: days.filter((d) => d.team_id === req.params.teamId).sort((a, b) => a.shoot_date.localeCompare(b.shoot_date)).map((d) => {
      const s = sheets.find((x) => x.shoot_day_id === d.id);
      const vis = sheetVisible(s, user.id, d.team_id);
      return { ...d, has_call_sheet: vis, call_sheet_status: vis ? s!.status : null };
    }) });
  });
  router.post(`${T}/shoot-days`, tp, validate(createShootDaySchema), (req, res) => {
    const user = owner(req, res, 'Only the team owner can add shoot days.'); if (!user) return;
    const d = req.body;
    const day: Day = {
      id: randomUUID(), team_id: req.params.teamId, shoot_date: d.shoot_date, title: d.title, call_time: time(d.call_time), wrap_time: time(d.wrap_time),
      location_name: d.location_name || null, address: d.address || null, notes: d.notes || null, status: d.status || 'planned', wrapped_at: null, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
    };
    days.push(day);
    res.status(201).json({ data: day });
  });
  router.patch(`${T}/shoot-days/:id`, ip, validate(updateShootDaySchema), (req, res) => {
    const user = owner(req, res, 'Only the team owner can change shoot days.'); if (!user) return;
    const day = find(days, req.params.teamId, req.params.id);
    if (!day) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that shoot day.');
    const before = { ...day };
    const d = { ...req.body };
    if (d.call_time !== undefined) d.call_time = time(d.call_time);
    if (d.wrap_time !== undefined) d.wrap_time = time(d.wrap_time);
    Object.assign(day, d, { updated_at: nowIso() });
    const moved = ['shoot_date', 'call_time', 'location_name', 'address', 'status'].some((k) => d[k] !== undefined && (before as any)[k] !== (day as any)[k]);
    if (moved) for (const id of others(day.team_id, user.id)) ctx.notify(id, 'MAKE_SHOOT_DAY_CHANGED', `Shoot day changed: ${day.title}`, day.shoot_date, { teamId: day.team_id, team_id: day.team_id, shootDayId: day.id });
    res.json({ data: day });
  });
  router.delete(`${T}/shoot-days/:id`, ip, (req, res) => {
    const user = owner(req, res, 'Only the team owner can delete shoot days.'); if (!user) return;
    const i = days.findIndex((d) => d.id === req.params.id && d.team_id === req.params.teamId);
    if (i < 0) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that shoot day.');
    const [gone] = days.splice(i, 1);
    const si = sheets.findIndex((s) => s.shoot_day_id === gone.id);
    if (si >= 0) sheets.splice(si, 1);
    res.json({ data: { deleted: true } });
  });
  const sheetView = (s: Sheet) => ({ ...s, shoot_day: days.find((d) => d.id === s.shoot_day_id) });
  router.get(`${T}/shoot-days/:dayId/call-sheet`, validate(teamDayParams, 'params'), (req, res) => {
    const user = member(req, res); if (!user) return;
    if (!days.some((d) => d.id === req.params.dayId && d.team_id === req.params.teamId)) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that shoot day.');
    const s = sheets.find((x) => x.shoot_day_id === req.params.dayId);
    res.json({ data: sheetVisible(s, user.id, req.params.teamId) ? sheetView(s!) : null });
  });
  router.put(`${T}/shoot-days/:dayId/call-sheet`, validate(teamDayParams, 'params'), validate(callSheetSchema), (req, res) => {
    const user = owner(req, res, 'Only the team owner can edit call sheets.'); if (!user) return;
    if (!days.some((d) => d.id === req.params.dayId && d.team_id === req.params.teamId)) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that shoot day.');
    const d = req.body;
    if ((d.entries || []).some((e: any) => e.user_id && !ctx.isActiveMember(req.params.teamId, e.user_id))) {
      return err(res, 400, 'VALIDATION_ERROR', 'A crew line points at someone who is not on this team.');
    }
    let s = sheets.find((x) => x.shoot_day_id === req.params.dayId);
    if (!s) {
      s = { id: randomUUID(), shoot_day_id: req.params.dayId, team_id: req.params.teamId, general_call_time: null, hospital_name: null, hospital_address: null, emergency_contact: null, weather_note: null, scenes: [], notes: null, status: 'draft', version: 1, published_at: null, created_at: nowIso(), updated_at: nowIso(), entries: [] };
      sheets.push(s);
    }
    for (const k of ['general_call_time', 'hospital_name', 'hospital_address', 'emergency_contact', 'weather_note', 'notes', 'scenes'] as const) {
      if (d[k] !== undefined) (s as any)[k] = k === 'general_call_time' ? time(d[k]) : d[k];
    }
    if (d.entries) s.entries = d.entries.map((e: any) => ({ id: randomUUID(), user_id: e.user_id || null, display_name: e.display_name, role: e.role || null, call_time: time(e.call_time), notes: e.notes || null }));
    s.updated_at = nowIso();
    res.json({ data: sheetView(s) });
  });
  router.get(`${T}/call-sheets`, tp, (req, res) => {
    const user = member(req, res); if (!user) return;
    res.json({ data: sheets.filter((s) => s.team_id === req.params.teamId && sheetVisible(s, user.id, s.team_id)).map((s) => {
      const d = days.find((x) => x.id === s.shoot_day_id)!;
      return { id: s.id, shoot_day_id: s.shoot_day_id, status: s.status, version: s.version, published_at: s.published_at, general_call_time: s.general_call_time, title: d.title, shoot_date: d.shoot_date };
    }) });
  });
  router.get(`${T}/call-sheets/:id`, ip, (req, res) => {
    const user = member(req, res); if (!user) return;
    const s = find(sheets, req.params.teamId, req.params.id);
    if (!s || !sheetVisible(s, user.id, s.team_id)) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that call sheet.');
    res.json({ data: sheetView(s) });
  });
  router.post(`${T}/call-sheets/:id/publish`, ip, (req, res) => {
    const user = owner(req, res, 'Only the team owner can publish call sheets.'); if (!user) return;
    const s = find(sheets, req.params.teamId, req.params.id);
    if (!s) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that call sheet.');
    const republish = s.status === 'published';
    s.status = 'published'; s.published_at = nowIso(); s.updated_at = nowIso(); if (republish) s.version += 1;
    const day = days.find((d) => d.id === s.shoot_day_id)!;
    for (const id of others(s.team_id, user.id)) {
      ctx.notify(id, 'MAKE_CALL_SHEET_PUBLISHED', republish ? `Call sheet updated (v${s.version})` : 'Call sheet is out', `${day.title}, ${day.shoot_date}`, { teamId: s.team_id, team_id: s.team_id, callSheetId: s.id, version: s.version });
    }
    res.json({ data: sheetView(s) });
  });

  // Files need the private bucket, so demo mode has none.
  router.get(`${T}/files`, tp, validate(filesQuery, 'query'), (req, res) => {
    if (!member(req, res)) return;
    res.json({ data: [] });
  });
  router.post(`${T}/files/init`, tp, validate(fileInitSchema), (req, res) => {
    if (!member(req, res)) return;
    err(res, 503, 'STORAGE_NOT_CONFIGURED', 'File sharing is not available in demo mode.');
  });
  router.post(`${T}/files/complete`, tp, validate(fileCompleteSchema), (req, res) => {
    if (!member(req, res)) return;
    err(res, 503, 'STORAGE_NOT_CONFIGURED', 'File sharing is not available in demo mode.');
  });
  router.get(`${T}/files/:id/url`, ip, (req, res) => { if (member(req, res)) err(res, 404, 'NOT_FOUND', 'We couldn\'t find that file.'); });
  router.delete(`${T}/files/:id`, ip, (req, res) => { if (member(req, res)) err(res, 404, 'NOT_FOUND', 'We couldn\'t find that file.'); });

  // Calls: scheduling only
  const icsOf = (c: Call) => ({ uid: c.ics_uid, title: c.title, startsAt: new Date(c.starts_at), durationMin: c.duration_min, joinUrl: c.join_url, notes: c.notes, sequence: c.sequence, cancelled: c.status === 'cancelled' });
  const callView = (c: Call) => ({ ...c, google_add_url: googleTemplateUrl(icsOf(c)) });
  const mayChangeCall = (c: Call, userId: string) => ctx.teamOwner(c.team_id) === userId || c.created_by === userId;
  router.get(`${T}/calls`, tp, validate(callsQuery, 'query'), (req, res) => {
    const user = member(req, res); if (!user) return;
    const up = req.query.upcoming === 'true';
    res.json({ data: calls.filter((c) => c.team_id === req.params.teamId && (!up || (c.status === 'scheduled' && new Date(c.starts_at).getTime() >= Date.now() - 3_600_000)))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((c) => ({ ...callView(c), my_calendar_status: null })) });
  });
  router.post(`${T}/calls`, tp, validate(createCallSchema), (req, res) => {
    const user = member(req, res); if (!user) return;
    const provider = providerForUrl(req.body.join_url);
    if (!provider) return err(res, 400, 'VALIDATION_ERROR', 'The meeting link must be a full https:// link.');
    const c: Call = {
      id: randomUUID(), team_id: req.params.teamId, title: req.body.title, starts_at: new Date(req.body.starts_at).toISOString(), duration_min: req.body.duration_min,
      join_url: req.body.join_url, provider, notes: req.body.notes || null, status: 'scheduled', ics_uid: `${randomUUID()}@konnect`, sequence: 0,
      created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
    };
    calls.push(c);
    for (const id of others(c.team_id, user.id)) ctx.notify(id, 'MAKE_CALL_SCHEDULED', `${user.full_name} scheduled a call`, c.title, { teamId: c.team_id, team_id: c.team_id, callId: c.id });
    res.status(201).json({ data: callView(c) });
  });
  router.patch(`${T}/calls/:id`, ip, validate(updateCallSchema), (req, res) => {
    const user = member(req, res); if (!user) return;
    const c = find(calls, req.params.teamId, req.params.id);
    if (!c) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that call.');
    if (!mayChangeCall(c, user.id)) return err(res, 403, 'FORBIDDEN', 'Only the owner or the person who scheduled the call can change it.');
    if (c.status === 'cancelled') return err(res, 409, 'CALL_CANCELLED', 'That call is cancelled.');
    const d = { ...req.body };
    if (d.join_url !== undefined) {
      const provider = providerForUrl(d.join_url);
      if (!provider) return err(res, 400, 'VALIDATION_ERROR', 'The meeting link must be a full https:// link.');
      d.provider = provider;
    }
    if (d.starts_at) d.starts_at = new Date(d.starts_at).toISOString();
    Object.assign(c, d, { sequence: c.sequence + 1, updated_at: nowIso() });
    for (const id of others(c.team_id, user.id)) ctx.notify(id, 'MAKE_CALL_SCHEDULED', `Call changed: ${c.title}`, c.title, { teamId: c.team_id, team_id: c.team_id, callId: c.id });
    res.json({ data: callView(c) });
  });
  router.delete(`${T}/calls/:id`, ip, (req, res) => {
    const user = member(req, res); if (!user) return;
    const c = find(calls, req.params.teamId, req.params.id);
    if (!c) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that call.');
    if (!mayChangeCall(c, user.id)) return err(res, 403, 'FORBIDDEN', 'Only the owner or the person who scheduled the call can cancel it.');
    if (c.status !== 'cancelled') {
      Object.assign(c, { status: 'cancelled', sequence: c.sequence + 1, updated_at: nowIso() });
      for (const id of others(c.team_id, user.id)) ctx.notify(id, 'MAKE_CALL_SCHEDULED', `Call cancelled: ${c.title}`, c.title, { teamId: c.team_id, team_id: c.team_id, callId: c.id });
    }
    res.json({ data: callView(c) });
  });
  router.get(`${T}/calls/:id/ics`, ip, (req, res) => {
    const user = member(req, res); if (!user) return;
    const c = find(calls, req.params.teamId, req.params.id);
    if (!c) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that call.');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="konnect-call.ics"');
    res.send(buildIcs(icsOf(c)));
  });
  router.post(`${T}/calls/:id/ics-link`, ip, (req, res) => {
    const user = member(req, res); if (!user) return;
    const c = find(calls, req.params.teamId, req.params.id);
    if (!c) return err(res, 404, 'NOT_FOUND', 'We couldn\'t find that call.');
    // Demo links point back at the authenticated route's sibling; there is no signing secret in demo mode.
    const exp = Math.floor(Date.now() / 1000) + 300;
    res.json({ data: { url: `${req.protocol}://${req.get('host')}/api/v1/make/teams/${c.team_id}/calls/${c.id}/ics`, expires_at: new Date(exp * 1000).toISOString() } });
  });

  // Calendar: demo mode never talks to Google.
  router.get('/calendar/status', (req, res) => {
    const user = ctx.requireUser(req, res); if (!user) return;
    res.json({ data: { configured: false, connected: false, provider: 'google', google_email: null, connected_at: null } });
  });
  router.post('/calendar/google/connect', (req, res) => {
    const user = ctx.requireUser(req, res); if (!user) return;
    err(res, 503, 'CALENDAR_NOT_CONFIGURED', 'Google Calendar is not available in demo mode. You can still download the .ics file.');
  });
  router.delete('/calendar/google', (req, res) => {
    const user = ctx.requireUser(req, res); if (!user) return;
    res.json({ data: { disconnected: true } });
  });
}
