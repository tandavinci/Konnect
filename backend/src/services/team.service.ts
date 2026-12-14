import type { PoolClient } from 'pg';
import { query, withTransaction } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { PaginationParams } from '../utils/pagination';
import { requireActiveMember } from '../middleware/teamMember';
import { notificationService } from './notification.service';
import { raveService } from './rave.service';
import { createDefaultChannels, emitMakeEvent, resolveChannel } from './make-channels';
import { consumeDaily } from '../middleware/redisRateLimit';

import { getIO } from './chat.service';

export class TeamService {
  private requireActiveMember(teamId: string, userId: string) {
    return requireActiveMember(teamId, userId);
  }

  /**
   * Create a project team (usually from accepted crew call applicants).
   * Adds the owner and the listed members in one transaction.
   * Members must be accepted applicants of a crew call the owner posted.
   */
  async createTeam(ownerId: string, data: {
    name: string;
    description?: string;
    crew_call_id?: string;
    project_start?: string;
    project_end?: string;
    location?: string;
    member_ids?: { user_id: string; role: string }[];
  }) {
    const members = (data.member_ids || []).filter((m) => m.user_id !== ownerId);

    if (members.length > 0 && !data.crew_call_id) {
      throw new AppError(403, 'You can only add people who were accepted on your crew call.', 'FORBIDDEN');
    }

    const team = await withTransaction(async (client) => {
      if (data.crew_call_id) {
        const call = await client.query(`SELECT poster_id FROM crew_calls WHERE id = $1`, [data.crew_call_id]);
        if (call.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
        if (call.rows[0].poster_id !== ownerId) {
          throw new AppError(403, 'You can only form a team from your own crew call.', 'FORBIDDEN');
        }

        if (members.length > 0) {
          const accepted = await client.query(
            `SELECT applicant_id FROM crew_call_applications
             WHERE crew_call_id = $1 AND status = 'accepted' AND applicant_id = ANY($2::uuid[])`,
            [data.crew_call_id, members.map((m) => m.user_id)]
          );
          const acceptedIds = new Set(accepted.rows.map((r) => r.applicant_id));
          if (members.some((m) => !acceptedIds.has(m.user_id))) {
            throw new AppError(403, 'You can only add people who were accepted on your crew call.', 'FORBIDDEN');
          }
        }
      }

      return this.insertTeam(client, ownerId, data, members);
    });

    // After commit: tell members, then post the first chat message
    for (const member of members) {
      notificationService.create({
        userId: member.user_id,
        type: 'TEAM_FORMED',
        title: 'You\'re on a new team',
        body: `You're on "${data.name}". Open the team to see who's on it.`,
        data: { teamId: team.id, team_id: team.id, type: 'TEAM_FORMED' },
      }).catch(() => {});
    }

    const ownerInfo = await query(`SELECT full_name FROM users WHERE id = $1`, [ownerId]);
    await this.insertMessage(team.id, ownerId, `${ownerInfo.rows[0]?.full_name || 'Owner'} started the team.`, 'system');

    return team;
  }

  private async insertTeam(
    client: PoolClient,
    ownerId: string,
    data: {
      name: string;
      description?: string;
      crew_call_id?: string;
      project_start?: string;
      project_end?: string;
      location?: string;
    },
    members: { user_id: string; role: string }[]
  ) {
    const result = await client.query(
      `INSERT INTO project_teams (name, description, owner_id, crew_call_id, project_start, project_end, location)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [data.name, data.description || null, ownerId, data.crew_call_id || null,
       data.project_start || null, data.project_end || null, data.location || null]
    );
    const team = result.rows[0];

    await client.query(
      `INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)`,
      [team.id, ownerId, 'Producer / Owner']
    );
    await createDefaultChannels(client, team.id, ownerId);

    for (const member of members) {
      await client.query(
        `INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (team_id, user_id) DO NOTHING`,
        [team.id, member.user_id, member.role]
      );
    }

    return team;
  }

  /**
   * Create a team directly from a crew call (all accepted applicants become members).
   * Requires an OPEN call owned by the caller. The team, its members and the
   * FILLED status change commit together or not at all.
   */
  async createTeamFromCrewCall(ownerId: string, crewCallId: string, teamName?: string) {
    const { team, members, name } = await withTransaction(async (client) => {
      // Lock the call so two requests can't both form a team from it
      const call = await client.query(
        `SELECT * FROM crew_calls WHERE id = $1 AND poster_id = $2 FOR UPDATE`,
        [crewCallId, ownerId]
      );
      if (call.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call under your account.', 'NOT_FOUND');
      if (call.rows[0].status !== 'OPEN') {
        throw new AppError(409, 'This crew call is no longer open, so a team can\'t be formed from it.', 'CREW_CALL_CLOSED');
      }

      const accepted = await client.query(
        `SELECT cca.applicant_id, ct.craft_name
         FROM crew_call_applications cca
         LEFT JOIN user_profiles up ON up.user_id = cca.applicant_id
         LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
         WHERE cca.crew_call_id = $1 AND cca.status = 'accepted'`,
        [crewCallId]
      );
      const memberList = accepted.rows.map((a) => ({
        user_id: a.applicant_id as string,
        role: (a.craft_name as string) || 'Crew',
      }));

      const teamData = {
        name: teamName || call.rows[0].title,
        description: call.rows[0].description,
        crew_call_id: crewCallId,
        project_start: call.rows[0].start_date,
        project_end: call.rows[0].end_date,
        location: call.rows[0].location_city,
      };
      const created = await this.insertTeam(client, ownerId, teamData, memberList);

      await client.query(`UPDATE crew_calls SET status = 'FILLED', updated_at = NOW() WHERE id = $1`, [crewCallId]);

      return { team: created, members: memberList, name: teamData.name };
    });

    for (const member of members) {
      notificationService.create({
        userId: member.user_id,
        type: 'TEAM_FORMED',
        title: 'You\'re on a new team',
        body: `You're on "${name}". Open the team to see who's on it.`,
        data: { teamId: team.id, team_id: team.id, crewCallId, crew_call_id: crewCallId, type: 'TEAM_FORMED' },
      }).catch(() => {});
    }

    const ownerInfo = await query(`SELECT full_name FROM users WHERE id = $1`, [ownerId]);
    await this.insertMessage(team.id, ownerId, `${ownerInfo.rows[0]?.full_name || 'Owner'} started the team.`, 'system');

    return team;
  }
  /**
   * Get all teams the user is a member of.
   */
  async getUserTeams(userId: string) {
    const result = await query(
      `SELECT pt.*, tm.role AS my_role,
              (SELECT COUNT(*) FROM team_members WHERE team_id = pt.id AND status = 'active') AS member_count,
              (SELECT message_text FROM team_messages WHERE team_id = pt.id ORDER BY created_at DESC LIMIT 1) AS last_message,
              (SELECT created_at FROM team_messages WHERE team_id = pt.id ORDER BY created_at DESC LIMIT 1) AS last_message_at
       FROM project_teams pt
       JOIN team_members tm ON tm.team_id = pt.id AND tm.user_id = $1
       WHERE tm.status = 'active' AND pt.status = 'active'
       ORDER BY last_message_at DESC NULLS LAST`,
      [userId]
    );
    return result.rows;
  }

  /**
   * Get team details with members.
   */
  async getTeamDetails(teamId: string, userId: string) {
    // Verify user is a member
    const membership = await query(
      `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
      [teamId, userId]
    );
    if (membership.rows.length === 0) throw new AppError(403, 'You\'re not on this team.', 'FORBIDDEN');

    const team = await query(`SELECT * FROM project_teams WHERE id = $1`, [teamId]);
    if (team.rows.length === 0) throw new AppError(404, 'We couldn\'t find that team.', 'NOT_FOUND');

    const members = await query(
      `SELECT tm.*, u.full_name, u.total_raves,
              up.headshot_url, ct.craft_name
       FROM team_members tm
       JOIN users u ON u.id = tm.user_id
       LEFT JOIN user_profiles up ON up.user_id = tm.user_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       WHERE tm.team_id = $1 AND tm.status = 'active'
       ORDER BY tm.joined_at`,
      [teamId]
    );

    return { ...team.rows[0], members: members.rows };
  }

  /**
   * Send a message to a team channel (default #general, so older clients keep working).
   * #announcements is writable by the team owner only.
   */
  async sendMessage(teamId: string, senderId: string, messageText: string, channelId?: string | null) {
    await this.requireActiveMember(teamId, senderId);
    const channel = await resolveChannel(teamId, channelId);
    if (channel.archived_at) throw new AppError(409, 'That channel is archived.', 'CHANNEL_ARCHIVED');
    const ownerId = (await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId])).rows[0]?.owner_id;
    const isOwner = ownerId === senderId;
    if ((channel.kind === 'announcements' || channel.is_readonly) && !isOwner) {
      throw new AppError(403, `Only the team owner can post in #${channel.name}.`, 'FORBIDDEN');
    }
    const slash = await this.runSlashCommand(teamId, senderId, isOwner, messageText.trim(), channel.id, channel.name);
    if (slash) return slash;
    const message = await this.insertMessage(teamId, senderId, messageText, 'text', channel.id);
    this.notifyMentions(teamId, senderId, messageText, channel.name).catch(() => {});
    return message;
  }

  /**
   * /callsheet HH:MM place [@lat,lng]  owner only, pins a call-time card
   * /wrap                              owner only, closes today's shoot day
   * /gear what is needed               any member, broadcasts an urgent kit need
   * Returns null when the text is not one of these commands.
   */
  private async runSlashCommand(
    teamId: string, senderId: string, isOwner: boolean, text: string, channelId: string, channelName: string
  ) {
    const m = /^\/(callsheet|wrap|gear)(?:\s+([\s\S]*))?$/i.exec(text);
    if (!m) return null;
    const command = m[1].toLowerCase();
    const args = (m[2] || '').trim();
    const others = (await query(
      `SELECT user_id FROM team_members WHERE team_id = $1 AND status = 'active' AND user_id <> $2`,
      [teamId, senderId]
    )).rows.map((r) => r.user_id as string);
    const notifyAll = (type: 'TEAM_CALLSHEET' | 'TEAM_GEAR_REQUEST', title: string, body: string) => {
      for (const userId of others) {
        notificationService.create({ userId, type, title, body, data: { teamId, team_id: teamId, channelId, type } }).catch(() => {});
      }
    };

    if (command === 'gear') {
      if (!args) throw new AppError(400, 'Say what you need, for example: /gear 2 C-stands and a 4x4 floppy', 'VALIDATION_ERROR');
      if (args.length > 300) throw new AppError(400, 'Keep the gear request under 300 characters.', 'VALIDATION_ERROR');
      await consumeDaily('team_gear', senderId, 10, 'You\'ve sent 10 gear alerts today. Try again tomorrow.');
      const msg = await this.insertMessage(teamId, senderId, `Gear needed: ${args}`, 'gear_alert', channelId, { card: { text: args } });
      notifyAll('TEAM_GEAR_REQUEST', `Gear needed in #${channelName}`, args);
      return msg;
    }

    if (!isOwner) {
      throw new AppError(403, `Only the team owner can use /${command}.`, 'FORBIDDEN');
    }

    if (command === 'callsheet') {
      const cs = /^(\d{1,2}):(\d{2})\s+(.+?)(?:\s+@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?))?$/.exec(args);
      const hh = cs ? Number(cs[1]) : -1;
      const mm = cs ? Number(cs[2]) : -1;
      const lat = cs && cs[4] !== undefined ? Number(cs[4]) : null;
      const lng = cs && cs[5] !== undefined ? Number(cs[5]) : null;
      const badPin = lat !== null && (lat < -90 || lat > 90 || (lng as number) < -180 || (lng as number) > 180);
      if (!cs || hh > 23 || mm > 59 || badPin || cs[3].length > 200) {
        throw new AppError(400, 'Use /callsheet HH:MM place, optionally ending with @lat,lng. Example: /callsheet 06:30 Film City Gate 2 @19.1663,72.8526', 'VALIDATION_ERROR');
      }
      const callTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      const today = (await query(`SELECT CURRENT_DATE::text AS d`)).rows[0].d as string;
      const card = { call_time: callTime, place: cs[3], latitude: lat, longitude: lng, shoot_date: today };
      const msg = await this.insertMessage(teamId, senderId, `Call ${callTime} at ${cs[3]}`, 'callsheet_card', channelId, { card, pinned: true });
      notifyAll('TEAM_CALLSHEET', `Call ${callTime}: ${cs[3]}`, 'Open the call-sheet card and tap Got it.');
      return msg;
    }

    // /wrap
    const wrapped = await this.wrapToday(teamId, senderId);
    return this.insertMessage(teamId, senderId, `Wrapped for ${wrapped.shoot_date}.`, 'wrap_card', channelId, { card: wrapped });
  }

  /** Mark today's shoot day shot, creating it when the team has none for today. */
  private async wrapToday(teamId: string, userId: string): Promise<{ shoot_day_id: string; shoot_date: string }> {
    const updated = await query(
      `UPDATE make_shoot_days SET status = 'shot', wrapped_at = NOW(), updated_at = NOW()
       WHERE team_id = $1 AND shoot_date = CURRENT_DATE AND status <> 'cancelled'
       RETURNING id, shoot_date::text AS shoot_date`,
      [teamId]
    );
    let row = updated.rows[0];
    if (!row) {
      const created = await query(
        `INSERT INTO make_shoot_days (team_id, shoot_date, title, status, wrapped_at, created_by)
         VALUES ($1, CURRENT_DATE, 'Shoot day', 'shot', NOW(), $2)
         RETURNING id, shoot_date::text AS shoot_date`,
        [teamId, userId]
      );
      row = created.rows[0];
    }
    emitMakeEvent(teamId, 'shoot_day', row.id);
    await raveService.tagVerifiedShootForTeam(teamId);
    return { shoot_day_id: row.id, shoot_date: row.shoot_date };
  }

  /**
   * Acknowledge a call-sheet card ("Got it"). Idempotent: a second tap changes nothing.
   * Members only; the card must belong to this team.
   */
  async ackMessage(teamId: string, userId: string, messageId: string) {
    await this.requireActiveMember(teamId, userId);
    const msg = await query(
      `SELECT id FROM team_messages WHERE id = $1 AND team_id = $2 AND message_type = 'callsheet_card'`,
      [messageId, teamId]
    );
    if (msg.rows.length === 0) throw new AppError(404, 'We couldn\'t find that call-sheet card.', 'NOT_FOUND');
    await query(
      `INSERT INTO team_message_acks (message_id, user_id) VALUES ($1, $2) ON CONFLICT (message_id, user_id) DO NOTHING`,
      [messageId, userId]
    );
    const count = (await query(`SELECT COUNT(*)::int AS n FROM team_message_acks WHERE message_id = $1`, [messageId])).rows[0].n as number;
    try {
      getIO().to(`team:${teamId}`).emit('team_ack', { team_id: teamId, message_id: messageId, user_id: userId, ack_count: count });
    } catch {}
    return { message_id: messageId, acked: true, ack_count: count };
  }

  /** Tell active members whose full name appears as "@Full Name" in the text. */
  private async notifyMentions(teamId: string, senderId: string, text: string, channelName: string) {
    if (!text.includes('@')) return;
    const lower = text.toLowerCase();
    const members = await query(
      `SELECT u.id, u.full_name FROM team_members tm JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id = $1 AND tm.status = 'active' AND tm.user_id <> $2`,
      [teamId, senderId]
    );
    const sender = await query(`SELECT full_name FROM users WHERE id = $1`, [senderId]);
    for (const m of members.rows) {
      if (!lower.includes(`@${String(m.full_name).toLowerCase()}`)) continue;
      await notificationService.create({
        userId: m.id,
        type: 'MAKE_MENTION',
        title: `${sender.rows[0]?.full_name || 'Someone'} mentioned you in #${channelName}`,
        body: text.length > 140 ? `${text.slice(0, 137)}...` : text,
        data: { teamId, team_id: teamId, type: 'MAKE_MENTION' },
      });
    }
  }

  /**
   * Store and broadcast a message without a membership check. Only for system
   * messages written by this service (for example "X left the team") and for
   * callers that already checked membership.
   */
  async insertMessage(
    teamId: string,
    senderId: string,
    messageText: string,
    messageType: string,
    channelId?: string | null,
    extra?: { card?: Record<string, unknown>; pinned?: boolean }
  ) {
    const channel = await resolveChannel(teamId, channelId);
    const result = await query(
      `INSERT INTO team_messages (team_id, sender_id, message_text, message_type, channel_id, card, pinned_at)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7::boolean THEN NOW() ELSE NULL END) RETURNING *`,
      [teamId, senderId, messageText, messageType, channel.id, extra?.card ? JSON.stringify(extra.card) : null, !!extra?.pinned]
    );
    const message = { ...result.rows[0], ack_count: 0, acked_by_me: false };

    // Get sender info for broadcast
    const sender = await query(`SELECT full_name FROM users WHERE id = $1`, [senderId]);
    const enrichedMessage = { ...message, sender_name: sender.rows[0]?.full_name || 'Unknown' };

    // Broadcast to all team members via Socket.io
    try {
      const io = getIO();
      io.to(`team:${teamId}`).emit('team_message', enrichedMessage);
    } catch {}

    return enrichedMessage;
  }

  /**
   * Get messages for a team channel (default #general).
   */
  async getTeamMessages(teamId: string, userId: string, limit: number = 50, before?: string, channelId?: string | null) {
    await this.requireActiveMember(teamId, userId);
    const channel = await resolveChannel(teamId, channelId);

    let whereClause = 'WHERE tm.team_id = $1 AND tm.channel_id = $2';
    const params: any[] = [teamId, channel.id, userId];

    if (before) {
      whereClause += ` AND tm.created_at < $${params.length + 1}`;
      params.push(before);
    }
    params.push(limit);

    const result = await query(
      `SELECT tm.*, u.full_name AS sender_name,
              (SELECT COUNT(*)::int FROM team_message_acks a WHERE a.message_id = tm.id) AS ack_count,
              EXISTS (SELECT 1 FROM team_message_acks a WHERE a.message_id = tm.id AND a.user_id = $3) AS acked_by_me
       FROM team_messages tm
       LEFT JOIN users u ON u.id = tm.sender_id
       ${whereClause}
       ORDER BY tm.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    return result.rows.reverse(); // Chronological order
  }
  /**
   * Add a member to an existing team (owner only).
   */
  async addMember(teamId: string, ownerId: string, userId: string, role: string) {
    const team = await query(`SELECT owner_id, name FROM project_teams WHERE id = $1`, [teamId]);
    if (team.rows.length === 0) throw new AppError(404, 'We couldn\'t find that team.', 'NOT_FOUND');
    if (team.rows[0].owner_id !== ownerId) throw new AppError(403, 'Only the team owner can add people.', 'FORBIDDEN');

    let upserted;
    try {
      // A person who left or was removed can be added again: reactivate the row.
      upserted = await query(
        `INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (team_id, user_id) DO UPDATE
           SET status = 'active', role = EXCLUDED.role, joined_at = NOW()
           WHERE team_members.status <> 'active'
         RETURNING id`,
        [teamId, userId, role]
      );
    } catch (err: any) {
      if (err.code === '23503') throw new AppError(404, 'We couldn\'t find that person.', 'NOT_FOUND');
      throw err;
    }
    if (upserted.rows.length === 0) {
      throw new AppError(409, 'That person is already on the team.', 'DUPLICATE');
    }

    // Notify the new member
    notificationService.create({
      userId,
      type: 'TEAM_MEMBER_ADDED',
      title: 'You\'ve been added to a team',
      body: `You're on "${team.rows[0].name}". Open the team to see who's on it.`,
      data: { teamId, team_id: teamId, type: 'TEAM_MEMBER_ADDED' },
    }).catch(() => {});

    // System message
    const newMember = await query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    await this.insertMessage(teamId, ownerId, `${newMember.rows[0]?.full_name} joined the team as ${role}`, 'system');
    return { added: true };
  }

  /**
   * Remove a member or leave a team.
   */
  async removeMember(teamId: string, requesterId: string, userId: string) {
    const team = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
    if (team.rows.length === 0) throw new AppError(404, 'We couldn\'t find that team.', 'NOT_FOUND');

    // Can remove yourself (leave) or owner can remove others
    if (requesterId !== userId && team.rows[0].owner_id !== requesterId) {
      throw new AppError(403, 'Only the team owner can remove people.', 'FORBIDDEN');
    }

    const updated = await query(
      `UPDATE team_members SET status = $3 WHERE team_id = $1 AND user_id = $2 AND status = 'active' RETURNING id`,
      [teamId, userId, requesterId === userId ? 'left' : 'removed']
    );
    if (updated.rows.length === 0) throw new AppError(404, 'That person isn\'t on the team.', 'NOT_FOUND');

    const memberInfo = await query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    await this.insertMessage(teamId, requesterId, `${memberInfo.rows[0]?.full_name} ${requesterId === userId ? 'left' : 'was removed from'} the team`, 'system');

    return { removed: true };
  }
}

export const teamService = new TeamService();

