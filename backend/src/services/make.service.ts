import { v4 as uuidv4 } from 'uuid';
import { query, withTransaction } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { requireActiveMember, requireTeamOwner } from '../middleware/teamMember';
import { getStorage } from '../storage';
import { buildIcs, googleTemplateUrl, IcsCall, providerForUrl } from '../utils/ics';
import { sign, verifySignature } from '../utils/tokenCrypto';
import {
  FILE_TYPES,
  MAX_DOC_BYTES,
  MAX_MEDIA_BYTES,
  MAX_TEAM_BYTES,
} from '../validators/make.validators';
import { emitMakeEvent, resolveChannel } from './make-channels';
import { calendarService } from './calendar.service';
import { notificationService } from './notification.service';
import { raveService } from './rave.service';
import { teamService } from './team.service';

const TASK_COLS = `t.id, t.team_id, t.channel_id, t.title, t.description, t.status, t.priority, t.assignee_id,
  t.due_date::text AS due_date, t.shoot_day_id, t.position, t.created_by, t.created_at, t.updated_at,
  u.full_name AS assignee_name`;
const DAY_COLS = `id, team_id, shoot_date::text AS shoot_date, title, call_time::text AS call_time,
  wrap_time::text AS wrap_time, location_name, address, notes, status, wrapped_at, created_by, created_at, updated_at`;
const SHEET_COLS = `id, shoot_day_id, team_id, general_call_time::text AS general_call_time, hospital_name,
  hospital_address, emergency_contact, weather_note, scenes, notes, status, version, published_at, created_at, updated_at`;
const CALL_COLS = `id, team_id, title, starts_at, duration_min, join_url, provider, notes, status, ics_uid,
  sequence, created_by, created_at, updated_at`;

const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null);

/** Fields of `patch` that exist, as "col = $n" pairs, for a parameterized UPDATE. Column names come from code, never from input. */
function setClause(patch: Record<string, unknown>, allowed: string[], startAt: number) {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const col of allowed) {
    if (patch[col] === undefined) continue;
    sets.push(`${col} = $${startAt + values.length}`);
    values.push(patch[col]);
  }
  return { sets, values };
}

async function otherMembers(teamId: string, exceptUserId: string): Promise<string[]> {
  const r = await query(
    `SELECT user_id FROM team_members WHERE team_id = $1 AND status = 'active' AND user_id <> $2`,
    [teamId, exceptUserId]
  );
  return r.rows.map((x: { user_id: string }) => x.user_id);
}

async function actorName(userId: string): Promise<string> {
  const r = await query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
  return r.rows[0]?.full_name || 'Someone';
}

async function notifyMany(userIds: string[], type: any, title: string, body: string, data: Record<string, unknown>) {
  await Promise.all(
    userIds.map((userId) =>
      notificationService.create({ userId, type, title, body, data: { ...data, type } }).catch(() => {})
    )
  );
}

export interface CallRow {
  id: string;
  team_id: string;
  title: string;
  starts_at: Date;
  duration_min: number;
  join_url: string;
  provider: string;
  notes: string | null;
  status: string;
  ics_uid: string;
  sequence: number;
}

export function callToIcs(c: CallRow): IcsCall {
  return {
    uid: c.ics_uid,
    title: c.title,
    startsAt: new Date(c.starts_at),
    durationMin: c.duration_min,
    joinUrl: c.join_url,
    notes: c.notes,
    sequence: c.sequence,
    cancelled: c.status === 'cancelled',
  };
}

export class MakeService {
  // ---------- Channels ----------
  async listChannels(teamId: string, userId: string) {
    await requireActiveMember(teamId, userId);
    await resolveChannel(teamId);
    const r = await query(
      `SELECT c.id, c.team_id, c.slug, c.name, c.kind, c.is_readonly, c.allowed_departments, c.archived_at, c.created_at,
              (SELECT COUNT(*)::int FROM team_messages m
                WHERE m.channel_id = c.id AND m.sender_id IS DISTINCT FROM $2 AND m.message_type <> 'system'
                  AND m.created_at > COALESCE(
                    (SELECT last_read_at FROM make_channel_reads cr WHERE cr.channel_id = c.id AND cr.user_id = $2),
                    (SELECT joined_at FROM team_members tm WHERE tm.team_id = c.team_id AND tm.user_id = $2))
              ) AS unread_count
       FROM make_channels c
       WHERE c.team_id = $1 AND c.archived_at IS NULL
       ORDER BY CASE c.kind WHEN 'general' THEN 0 WHEN 'announcements' THEN 1 WHEN 'department' THEN 2 ELSE 3 END, c.name`,
      [teamId, userId]
    );
    return r.rows;
  }

  async createChannel(teamId: string, userId: string, name: string) {
    await requireTeamOwner(teamId, userId, 'Only the team owner can create channels.');
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    if (!slug) throw new AppError(400, 'Use letters or numbers in the channel name.', 'VALIDATION_ERROR');
    const r = await query(
      `INSERT INTO make_channels (team_id, slug, name, kind, created_by) VALUES ($1, $2, $3, 'custom', $4)
       ON CONFLICT (team_id, slug) DO NOTHING
       RETURNING id, team_id, slug, name, kind, is_readonly, allowed_departments, archived_at, created_at`,
      [teamId, slug, slug, userId]
    );
    if (r.rows.length === 0) throw new AppError(409, 'A channel with that name already exists.', 'DUPLICATE');
    emitMakeEvent(teamId, 'channel', r.rows[0].id);
    return { ...r.rows[0], unread_count: 0 };
  }

  async markRead(teamId: string, userId: string, channelId: string) {
    await requireActiveMember(teamId, userId);
    const channel = await resolveChannel(teamId, channelId);
    await query(
      `INSERT INTO make_channel_reads (channel_id, user_id, last_read_at) VALUES ($1, $2, NOW())
       ON CONFLICT (channel_id, user_id) DO UPDATE SET last_read_at = NOW()`,
      [channel.id, userId]
    );
    return { read: true };
  }

  // ---------- Tasks ----------
  private async assertAssignable(teamId: string, assigneeId?: string | null) {
    if (!assigneeId) return;
    const r = await query(
      `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
      [teamId, assigneeId]
    );
    if (r.rows.length === 0) throw new AppError(400, 'You can only assign a task to someone on this team.', 'VALIDATION_ERROR');
  }

  private async assertDayInTeam(teamId: string, dayId?: string | null) {
    if (!dayId) return;
    const r = await query(`SELECT 1 FROM make_shoot_days WHERE id = $1 AND team_id = $2`, [dayId, teamId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that shoot day.', 'NOT_FOUND');
  }

  async listTasks(teamId: string, userId: string, f: { status?: string; assignee_id?: string; mine?: string }) {
    await requireActiveMember(teamId, userId);
    const params: unknown[] = [teamId];
    let where = 't.team_id = $1';
    if (f.status) { params.push(f.status); where += ` AND t.status = $${params.length}`; }
    if (f.mine === 'true') { params.push(userId); where += ` AND t.assignee_id = $${params.length}`; }
    else if (f.assignee_id) { params.push(f.assignee_id); where += ` AND t.assignee_id = $${params.length}`; }
    const r = await query(
      `SELECT ${TASK_COLS} FROM make_tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE ${where} ORDER BY t.position, t.created_at`,
      params
    );
    return r.rows;
  }

  private async getTask(teamId: string, id: string) {
    const r = await query(
      `SELECT ${TASK_COLS} FROM make_tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.id = $1 AND t.team_id = $2`,
      [id, teamId]
    );
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that task.', 'NOT_FOUND');
    return r.rows[0];
  }

  async createTask(teamId: string, userId: string, data: any) {
    await requireActiveMember(teamId, userId);
    await this.assertAssignable(teamId, data.assignee_id);
    await this.assertDayInTeam(teamId, data.shoot_day_id);
    if (data.channel_id) await resolveChannel(teamId, data.channel_id);
    const r = await query(
      `INSERT INTO make_tasks (team_id, channel_id, title, description, status, priority, assignee_id, due_date, shoot_day_id, position, created_by)
       VALUES ($1, $2, $3, $4, COALESCE($5, 'todo'), COALESCE($6, 'normal'), $7, $8, $9,
               (SELECT COALESCE(MAX(position), 0) + 1 FROM make_tasks WHERE team_id = $1), $10)
       RETURNING id`,
      [teamId, data.channel_id || null, data.title, data.description || null, data.status || null, data.priority || null,
       data.assignee_id || null, data.due_date || null, data.shoot_day_id || null, userId]
    );
    const task = await this.getTask(teamId, r.rows[0].id);
    emitMakeEvent(teamId, 'task', task.id);
    if (task.assignee_id && task.assignee_id !== userId) await this.notifyAssigned(task, userId);
    return task;
  }

  private async notifyAssigned(task: any, actorId: string) {
    const name = await actorName(actorId);
    await notifyMany([task.assignee_id], 'MAKE_TASK_ASSIGNED', `${name} gave you a task`, task.title, {
      teamId: task.team_id, team_id: task.team_id, taskId: task.id,
    });
  }

  async updateTask(teamId: string, userId: string, id: string, patch: any) {
    await requireActiveMember(teamId, userId);
    const current = await this.getTask(teamId, id);
    const team = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
    const mayEdit = team.rows[0]?.owner_id === userId || current.created_by === userId || current.assignee_id === userId;
    if (!mayEdit) throw new AppError(403, 'Only the owner, the person who made the task, or its assignee can change it.', 'FORBIDDEN');
    if (patch.assignee_id !== undefined) await this.assertAssignable(teamId, patch.assignee_id);
    if (patch.shoot_day_id !== undefined) await this.assertDayInTeam(teamId, patch.shoot_day_id);
    if (patch.channel_id) await resolveChannel(teamId, patch.channel_id);
    const { sets, values } = setClause(patch, ['title', 'description', 'status', 'priority', 'assignee_id', 'due_date', 'shoot_day_id', 'channel_id', 'position'], 3);
    await query(`UPDATE make_tasks SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 AND team_id = $2`, [id, teamId, ...values]);
    const task = await this.getTask(teamId, id);
    emitMakeEvent(teamId, 'task', id);
    if (patch.assignee_id && patch.assignee_id !== current.assignee_id && patch.assignee_id !== userId) {
      await this.notifyAssigned(task, userId);
    }
    return task;
  }

  async deleteTask(teamId: string, userId: string, id: string) {
    await requireActiveMember(teamId, userId);
    const current = await this.getTask(teamId, id);
    const team = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
    if (team.rows[0]?.owner_id !== userId && current.created_by !== userId) {
      throw new AppError(403, 'Only the owner or the person who made the task can delete it.', 'FORBIDDEN');
    }
    await query(`DELETE FROM make_tasks WHERE id = $1 AND team_id = $2`, [id, teamId]);
    emitMakeEvent(teamId, 'task', id);
    return { deleted: true };
  }

  // ---------- Shoot days ----------
  async listShootDays(teamId: string, userId: string) {
    await requireActiveMember(teamId, userId);
    const r = await query(
      `SELECT d.id, d.team_id, d.shoot_date::text AS shoot_date, d.title, d.call_time::text AS call_time,
              d.wrap_time::text AS wrap_time, d.location_name, d.address, d.notes, d.status, d.wrapped_at, d.created_by, d.created_at, d.updated_at,
              (s.id IS NOT NULL AND (s.status = 'published' OR $2 = p.owner_id)) AS has_call_sheet,
              CASE WHEN s.status = 'published' OR $2 = p.owner_id THEN s.status END AS call_sheet_status
       FROM make_shoot_days d
       JOIN project_teams p ON p.id = d.team_id
       LEFT JOIN make_call_sheets s ON s.shoot_day_id = d.id
       WHERE d.team_id = $1 ORDER BY d.shoot_date, d.call_time NULLS LAST`,
      [teamId, userId]
    );
    return r.rows;
  }

  private async getDay(teamId: string, id: string) {
    const r = await query(`SELECT ${DAY_COLS} FROM make_shoot_days WHERE id = $1 AND team_id = $2`, [id, teamId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that shoot day.', 'NOT_FOUND');
    return r.rows[0];
  }

  async createShootDay(teamId: string, userId: string, data: any) {
    await requireTeamOwner(teamId, userId, 'Only the team owner can add shoot days.');
    const r = await query(
      `INSERT INTO make_shoot_days (team_id, shoot_date, title, call_time, wrap_time, location_name, address, notes, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, 'planned'), $10) RETURNING id`,
      [teamId, data.shoot_date, data.title, data.call_time || null, data.wrap_time || null, data.location_name || null,
       data.address || null, data.notes || null, data.status || null, userId]
    );
    emitMakeEvent(teamId, 'shoot_day', r.rows[0].id);
    return this.getDay(teamId, r.rows[0].id);
  }

  async updateShootDay(teamId: string, userId: string, id: string, patch: any) {
    await requireTeamOwner(teamId, userId, 'Only the team owner can change shoot days.');
    const before = await this.getDay(teamId, id);
    const { sets, values } = setClause(patch, ['shoot_date', 'title', 'call_time', 'wrap_time', 'location_name', 'address', 'notes', 'status'], 3);
    await query(`UPDATE make_shoot_days SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 AND team_id = $2`, [id, teamId, ...values]);
    const day = await this.getDay(teamId, id);
    emitMakeEvent(teamId, 'shoot_day', id);
    if (day.status === 'shot' && (before as any).status !== 'shot') await raveService.tagVerifiedShootForTeam(teamId);
    const moved = ['shoot_date', 'call_time', 'location_name', 'address', 'status'].some(
      (k) => patch[k] !== undefined && (before as any)[k] !== (day as any)[k]
    );
    if (moved) {
      const others = await otherMembers(teamId, userId);
      const cancelled = day.status === 'cancelled';
      await notifyMany(others, 'MAKE_SHOOT_DAY_CHANGED',
        cancelled ? `Shoot day cancelled: ${day.title}` : `Shoot day changed: ${day.title}`,
        `${day.shoot_date}${day.call_time ? ` call ${hhmm(day.call_time)}` : ''}${day.location_name ? ` at ${day.location_name}` : ''}`,
        { teamId, team_id: teamId, shootDayId: id });
    }
    return day;
  }

  async deleteShootDay(teamId: string, userId: string, id: string) {
    await requireTeamOwner(teamId, userId, 'Only the team owner can delete shoot days.');
    const day = await this.getDay(teamId, id);
    await query(`DELETE FROM make_shoot_days WHERE id = $1 AND team_id = $2`, [id, teamId]);
    emitMakeEvent(teamId, 'shoot_day', id);
    const others = await otherMembers(teamId, userId);
    await notifyMany(others, 'MAKE_SHOOT_DAY_CHANGED', `Shoot day removed: ${day.title}`, day.shoot_date, {
      teamId, team_id: teamId, shootDayId: id,
    });
    return { deleted: true };
  }

  // ---------- Call sheets ----------
  private async loadSheet(teamId: string, sheetId: string, userId: string) {
    const r = await query(
      `SELECT ${SHEET_COLS.split(',').map((c) => c.trim()).join(', ')}
       FROM make_call_sheets WHERE id = $1 AND team_id = $2`,
      [sheetId, teamId]
    );
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that call sheet.', 'NOT_FOUND');
    const sheet = r.rows[0];
    const owner = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
    // A draft is visible to the owner only; for everyone else it does not exist yet.
    if (sheet.status !== 'published' && owner.rows[0]?.owner_id !== userId) {
      throw new AppError(404, 'We couldn\'t find that call sheet.', 'NOT_FOUND');
    }
    const day = await this.getDay(teamId, sheet.shoot_day_id);
    const entries = await query(
      `SELECT id, user_id, display_name, role, call_time::text AS call_time, notes
       FROM make_call_sheet_entries WHERE call_sheet_id = $1 ORDER BY call_time NULLS LAST, display_name`,
      [sheetId]
    );
    return { ...sheet, shoot_day: day, entries: entries.rows };
  }

  async listCallSheets(teamId: string, userId: string) {
    await requireActiveMember(teamId, userId);
    const r = await query(
      `SELECT s.id, s.shoot_day_id, s.status, s.version, s.published_at, s.general_call_time::text AS general_call_time,
              d.title, d.shoot_date::text AS shoot_date
       FROM make_call_sheets s
       JOIN make_shoot_days d ON d.id = s.shoot_day_id
       JOIN project_teams p ON p.id = s.team_id
       WHERE s.team_id = $1 AND (s.status = 'published' OR p.owner_id = $2)
       ORDER BY d.shoot_date DESC`,
      [teamId, userId]
    );
    return r.rows;
  }

  async getCallSheet(teamId: string, userId: string, sheetId: string) {
    await requireActiveMember(teamId, userId);
    return this.loadSheet(teamId, sheetId, userId);
  }

  /** The sheet for a shoot day (owner: even a draft; members: published only), or null. */
  async getCallSheetForDay(teamId: string, userId: string, dayId: string) {
    await requireActiveMember(teamId, userId);
    await this.getDay(teamId, dayId);
    const r = await query(`SELECT id FROM make_call_sheets WHERE shoot_day_id = $1 AND team_id = $2`, [dayId, teamId]);
    if (r.rows.length === 0) return null;
    try {
      return await this.loadSheet(teamId, r.rows[0].id, userId);
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 404) return null;
      throw err;
    }
  }

  async saveCallSheet(teamId: string, userId: string, dayId: string, data: any) {
    await requireTeamOwner(teamId, userId, 'Only the team owner can edit call sheets.');
    await this.getDay(teamId, dayId);
    const sheetId = await withTransaction(async (client) => {
      const up = await client.query(
        `INSERT INTO make_call_sheets (shoot_day_id, team_id, general_call_time, hospital_name, hospital_address,
           emergency_contact, weather_note, scenes, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::jsonb, '[]'::jsonb), $9)
         ON CONFLICT (shoot_day_id) DO UPDATE SET
           general_call_time = CASE WHEN $10 THEN EXCLUDED.general_call_time ELSE make_call_sheets.general_call_time END,
           hospital_name = CASE WHEN $11 THEN EXCLUDED.hospital_name ELSE make_call_sheets.hospital_name END,
           hospital_address = CASE WHEN $12 THEN EXCLUDED.hospital_address ELSE make_call_sheets.hospital_address END,
           emergency_contact = CASE WHEN $13 THEN EXCLUDED.emergency_contact ELSE make_call_sheets.emergency_contact END,
           weather_note = CASE WHEN $14 THEN EXCLUDED.weather_note ELSE make_call_sheets.weather_note END,
           scenes = CASE WHEN $15 THEN EXCLUDED.scenes ELSE make_call_sheets.scenes END,
           notes = CASE WHEN $16 THEN EXCLUDED.notes ELSE make_call_sheets.notes END,
           updated_at = NOW()
         RETURNING id`,
        [dayId, teamId, data.general_call_time || null, data.hospital_name || null, data.hospital_address || null,
         data.emergency_contact || null, data.weather_note || null,
         data.scenes ? JSON.stringify(data.scenes) : null, data.notes || null,
         data.general_call_time !== undefined, data.hospital_name !== undefined, data.hospital_address !== undefined,
         data.emergency_contact !== undefined, data.weather_note !== undefined, data.scenes !== undefined, data.notes !== undefined]
      );
      const id = up.rows[0].id as string;
      if (data.entries) {
        const memberIds = (await client.query(
          `SELECT user_id FROM team_members WHERE team_id = $1 AND status = 'active'`, [teamId]
        )).rows.map((x: { user_id: string }) => x.user_id);
        for (const e of data.entries) {
          if (e.user_id && !memberIds.includes(e.user_id)) {
            throw new AppError(400, 'A crew line points at someone who is not on this team.', 'VALIDATION_ERROR');
          }
        }
        await client.query(`DELETE FROM make_call_sheet_entries WHERE call_sheet_id = $1`, [id]);
        for (const e of data.entries) {
          await client.query(
            `INSERT INTO make_call_sheet_entries (call_sheet_id, user_id, display_name, role, call_time, notes)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [id, e.user_id || null, e.display_name, e.role || null, e.call_time || null, e.notes || null]
          );
        }
      }
      return id;
    });
    emitMakeEvent(teamId, 'call_sheet', sheetId);
    return this.loadSheet(teamId, sheetId, userId);
  }

  async publishCallSheet(teamId: string, userId: string, sheetId: string) {
    await requireTeamOwner(teamId, userId, 'Only the team owner can publish call sheets.');
    const current = await query(`SELECT status FROM make_call_sheets WHERE id = $1 AND team_id = $2`, [sheetId, teamId]);
    if (current.rows.length === 0) throw new AppError(404, 'We couldn\'t find that call sheet.', 'NOT_FOUND');
    const republish = current.rows[0].status === 'published';
    await query(
      `UPDATE make_call_sheets SET status = 'published', published_at = NOW(), updated_at = NOW(),
              version = version + $3
       WHERE id = $1 AND team_id = $2`,
      [sheetId, teamId, republish ? 1 : 0]
    );
    const sheet = await this.loadSheet(teamId, sheetId, userId);
    emitMakeEvent(teamId, 'call_sheet', sheetId);
    const others = await otherMembers(teamId, userId);
    await notifyMany(others, 'MAKE_CALL_SHEET_PUBLISHED',
      republish ? `Call sheet updated (v${sheet.version})` : 'Call sheet is out',
      `${sheet.shoot_day.title}, ${sheet.shoot_day.shoot_date}`,
      { teamId, team_id: teamId, callSheetId: sheetId, version: sheet.version });
    return sheet;
  }

  // ---------- Files (private bucket) ----------
  async fileInit(teamId: string, userId: string, data: { name: string; mime: string; bytes: number; channel_id?: string }) {
    await requireActiveMember(teamId, userId);
    const cap = FILE_TYPES[data.mime] === 'media' ? MAX_MEDIA_BYTES : MAX_DOC_BYTES;
    if (data.bytes > cap) {
      throw new AppError(400, `That file is ${Math.ceil(data.bytes / 1024 / 1024)} MB. The limit for this type is ${cap / 1024 / 1024} MB.`, 'FILE_TOO_LARGE');
    }
    const channel = await resolveChannel(teamId, data.channel_id);
    const used = await query(
      `SELECT COALESCE(SUM(bytes), 0)::bigint AS total FROM make_files WHERE team_id = $1 AND status = 'ready'`,
      [teamId]
    );
    if (Number(used.rows[0].total) + data.bytes > MAX_TEAM_BYTES) {
      throw new AppError(409, 'This team is out of file space (2 GB). Delete something first.', 'TEAM_STORAGE_FULL');
    }
    const ext = (data.name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || 'bin').toLowerCase();
    const key = `make/${teamId}/${uuidv4()}.${ext}`;
    const post = await getStorage('private').presignPost(key, { maxBytes: cap, contentType: data.mime, expiresSeconds: 600 });
    const r = await query(
      `INSERT INTO make_files (team_id, channel_id, uploaded_by, name, storage_key, mime, bytes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending') RETURNING id`,
      [teamId, channel.id, userId, data.name, key, data.mime, data.bytes]
    );
    return { file_id: r.rows[0].id, key, upload: post, max_bytes: cap, expires_in: 600 };
  }

  private fileView(row: any) {
    const { storage_key, ...rest } = row;
    return rest;
  }

  async fileComplete(teamId: string, userId: string, fileId: string) {
    await requireActiveMember(teamId, userId);
    const r = await query(`SELECT * FROM make_files WHERE id = $1 AND team_id = $2`, [fileId, teamId]);
    const file = r.rows[0];
    if (!file || file.uploaded_by !== userId) throw new AppError(404, 'We couldn\'t find that upload.', 'NOT_FOUND');
    if (file.status === 'ready') return this.fileView(file);
    const priv = getStorage('private');
    const reject = async (message: string, code: string): Promise<never> => {
      await priv.delete(file.storage_key).catch(() => {});
      await query(`DELETE FROM make_files WHERE id = $1`, [fileId]);
      throw new AppError(400, message, code);
    };
    const head = await priv.head(file.storage_key);
    if (!head) throw new AppError(400, 'We didn\'t receive that file. Upload it again.', 'UPLOAD_MISSING');
    const cap = FILE_TYPES[file.mime] === 'media' ? MAX_MEDIA_BYTES : MAX_DOC_BYTES;
    if (head.size > cap) await reject('That file is over the size limit.', 'FILE_TOO_LARGE');
    const first = await priv.getRange(file.storage_key, 0, 7).catch(() => Buffer.alloc(0));
    const magicOk =
      file.mime === 'application/pdf' ? first.subarray(0, 4).toString('latin1') === '%PDF'
      : file.mime === 'image/png' ? first.subarray(1, 4).toString('latin1') === 'PNG'
      : file.mime === 'image/jpeg' ? first[0] === 0xff && first[1] === 0xd8
      : file.mime === 'image/webp' ? first.subarray(0, 4).toString('latin1') === 'RIFF'
      : true;
    if (!magicOk) await reject('That file is not the type it says it is.', 'INVALID_FILE_TYPE');
    const updated = await query(
      `UPDATE make_files SET status = 'ready', bytes = $2 WHERE id = $1 RETURNING *`,
      [fileId, head.size]
    );
    const view = this.fileView(updated.rows[0]);
    const name = await actorName(userId);
    await this.insertFileMessage(teamId, userId, file, name);
    emitMakeEvent(teamId, 'file', fileId);
    const others = await otherMembers(teamId, userId);
    await notifyMany(others, 'MAKE_FILE_SHARED', `${name} shared a file`, file.name, { teamId, team_id: teamId, fileId });
    return view;
  }

  /** A link card in chat: message_type 'file' with the file id, so members open it through a signed URL. */
  private async insertFileMessage(teamId: string, userId: string, file: any, name: string) {
    await teamService.insertMessage(teamId, userId, `${name} shared ${file.name}`, 'file', file.channel_id);
  }

  async listFiles(teamId: string, userId: string, channelId?: string) {
    await requireActiveMember(teamId, userId);
    const params: unknown[] = [teamId];
    let where = `f.team_id = $1 AND f.status = 'ready'`;
    if (channelId) { params.push(channelId); where += ` AND f.channel_id = $2`; }
    const r = await query(
      `SELECT f.id, f.team_id, f.channel_id, f.uploaded_by, f.name, f.mime, f.bytes, f.status, f.created_at,
              u.full_name AS uploader_name
       FROM make_files f LEFT JOIN users u ON u.id = f.uploaded_by
       WHERE ${where} ORDER BY f.created_at DESC LIMIT 200`,
      params
    );
    return r.rows;
  }

  /** Signed GET for an active member only. 5 minutes. */
  async fileUrl(teamId: string, userId: string, fileId: string) {
    await requireActiveMember(teamId, userId);
    const r = await query(`SELECT storage_key, name, mime FROM make_files WHERE id = $1 AND team_id = $2 AND status = 'ready'`, [fileId, teamId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that file.', 'NOT_FOUND');
    const url = await getStorage('private').presignGet(r.rows[0].storage_key, 300);
    return { url, name: r.rows[0].name, mime: r.rows[0].mime, expires_in: 300 };
  }

  async deleteFile(teamId: string, userId: string, fileId: string) {
    await requireActiveMember(teamId, userId);
    const r = await query(`SELECT storage_key, uploaded_by FROM make_files WHERE id = $1 AND team_id = $2`, [fileId, teamId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that file.', 'NOT_FOUND');
    const owner = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
    if (owner.rows[0]?.owner_id !== userId && r.rows[0].uploaded_by !== userId) {
      throw new AppError(403, 'Only the owner or the person who uploaded it can remove a file.', 'FORBIDDEN');
    }
    await getStorage('private').delete(r.rows[0].storage_key).catch(() => {});
    await query(`DELETE FROM make_files WHERE id = $1`, [fileId]);
    emitMakeEvent(teamId, 'file', fileId);
    return { deleted: true };
  }

  // ---------- Calls (scheduling only, nothing is hosted) ----------
  callView(c: any) {
    const ics = callToIcs(c);
    return { ...c, google_add_url: googleTemplateUrl(ics) };
  }

  async listCalls(teamId: string, userId: string, upcoming?: string) {
    await requireActiveMember(teamId, userId);
    const r = await query(
      `SELECT ${CALL_COLS} FROM make_calls WHERE team_id = $1 ${upcoming === 'true' ? `AND starts_at >= NOW() - INTERVAL '1 hour' AND status = 'scheduled'` : ''}
       ORDER BY starts_at`,
      [teamId]
    );
    const mine = await query(`SELECT call_id, status, last_error FROM make_call_calendar_events WHERE user_id = $1`, [userId]);
    const byCall = new Map(mine.rows.map((m: any) => [m.call_id, m]));
    return r.rows.map((c: any) => ({
      ...this.callView(c),
      my_calendar_status: (byCall.get(c.id) as any)?.status || null,
    }));
  }

  async getCall(teamId: string, userId: string, callId: string): Promise<CallRow> {
    await requireActiveMember(teamId, userId);
    const r = await query(`SELECT ${CALL_COLS} FROM make_calls WHERE id = $1 AND team_id = $2`, [callId, teamId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that call.', 'NOT_FOUND');
    return r.rows[0];
  }

  async createCall(teamId: string, userId: string, data: any) {
    await requireActiveMember(teamId, userId);
    const provider = providerForUrl(data.join_url);
    if (!provider) throw new AppError(400, 'The meeting link must be a full https:// link.', 'VALIDATION_ERROR');
    const r = await query(
      `INSERT INTO make_calls (team_id, title, starts_at, duration_min, join_url, provider, notes, ics_uid, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${CALL_COLS}`,
      [teamId, data.title, data.starts_at, data.duration_min, data.join_url, provider, data.notes || null,
       `${uuidv4()}@konnect`, userId]
    );
    const call = r.rows[0];
    emitMakeEvent(teamId, 'call', call.id);
    await this.afterCallChange(call, userId, 'scheduled');
    return this.callView(call);
  }

  async updateCall(teamId: string, userId: string, callId: string, patch: any) {
    const current = await this.getCall(teamId, userId, callId);
    const owner = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
    const created = await query(`SELECT created_by FROM make_calls WHERE id = $1`, [callId]);
    if (owner.rows[0]?.owner_id !== userId && created.rows[0]?.created_by !== userId) {
      throw new AppError(403, 'Only the owner or the person who scheduled the call can change it.', 'FORBIDDEN');
    }
    if (current.status === 'cancelled') throw new AppError(409, 'That call is cancelled.', 'CALL_CANCELLED');
    const next: Record<string, unknown> = { ...patch };
    if (patch.join_url !== undefined) {
      const provider = providerForUrl(patch.join_url);
      if (!provider) throw new AppError(400, 'The meeting link must be a full https:// link.', 'VALIDATION_ERROR');
      next.provider = provider;
    }
    const { sets, values } = setClause(next, ['title', 'starts_at', 'duration_min', 'join_url', 'provider', 'notes'], 3);
    const r = await query(
      `UPDATE make_calls SET ${sets.join(', ')}, sequence = sequence + 1, updated_at = NOW()
       WHERE id = $1 AND team_id = $2 RETURNING ${CALL_COLS}`,
      [callId, teamId, ...values]
    );
    emitMakeEvent(teamId, 'call', callId);
    await this.afterCallChange(r.rows[0], userId, 'changed');
    return this.callView(r.rows[0]);
  }

  async cancelCall(teamId: string, userId: string, callId: string) {
    const current = await this.getCall(teamId, userId, callId);
    const owner = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
    const created = await query(`SELECT created_by FROM make_calls WHERE id = $1`, [callId]);
    if (owner.rows[0]?.owner_id !== userId && created.rows[0]?.created_by !== userId) {
      throw new AppError(403, 'Only the owner or the person who scheduled the call can cancel it.', 'FORBIDDEN');
    }
    if (current.status === 'cancelled') return this.callView(current);
    const r = await query(
      `UPDATE make_calls SET status = 'cancelled', sequence = sequence + 1, updated_at = NOW()
       WHERE id = $1 AND team_id = $2 RETURNING ${CALL_COLS}`,
      [callId, teamId]
    );
    emitMakeEvent(teamId, 'call', callId);
    await this.afterCallChange(r.rows[0], userId, 'cancelled');
    return this.callView(r.rows[0]);
  }

  private async afterCallChange(call: CallRow, actorId: string, what: 'scheduled' | 'changed' | 'cancelled') {
    const name = await actorName(actorId);
    const others = await otherMembers(call.team_id, actorId);
    const when = new Date(call.starts_at).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    await notifyMany(others, 'MAKE_CALL_SCHEDULED',
      what === 'scheduled' ? `${name} scheduled a call` : what === 'cancelled' ? `Call cancelled: ${call.title}` : `Call changed: ${call.title}`,
      `${call.title}, ${when}`,
      { teamId: call.team_id, team_id: call.team_id, callId: call.id });
    // Google sync is best effort and records its own errors per member.
    calendarService.syncCall(call.id).catch(() => {});
  }

  // ---------- ICS ----------
  async icsFor(teamId: string, userId: string, callId: string): Promise<string> {
    const call = await this.getCall(teamId, userId, callId);
    return buildIcs(callToIcs(call));
  }

  /** A 5-minute signed link for apps that cannot send a Bearer header on a download. */
  async icsLink(teamId: string, userId: string, callId: string, base: string) {
    await this.getCall(teamId, userId, callId);
    const exp = Math.floor(Date.now() / 1000) + 300;
    const sig = sign('ics', `${callId}.${userId}.${exp}`);
    const url = `${base}/api/v1/make/ics/${callId}?u=${userId}&exp=${exp}&sig=${sig}`;
    return { url, expires_at: new Date(exp * 1000).toISOString() };
  }

  async icsFromSignedLink(callId: string, userId: string, exp: number, sig: string): Promise<string> {
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000) || !verifySignature('ics', `${callId}.${userId}.${exp}`, sig)) {
      throw new AppError(403, 'This calendar link expired. Ask for a new one.', 'LINK_EXPIRED');
    }
    const r = await query(`SELECT team_id FROM make_calls WHERE id = $1`, [callId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that call.', 'NOT_FOUND');
    return this.icsFor(r.rows[0].team_id, userId, callId);
  }
}

export const makeService = new MakeService();
