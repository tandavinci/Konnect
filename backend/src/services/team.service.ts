import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { PaginationParams } from '../utils/pagination';
import { notificationService } from './notification.service';

let _getIO: (() => import('socket.io').Server) | null = null;
function getIO() {
  if (!_getIO) { _getIO = require('./chat.service').getIO; }
  return _getIO!();
}

export class TeamService {
  /**
   * Create a project team (usually from accepted crew call applicants).
   * Automatically adds the owner and all accepted applicants as members.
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
    const result = await query(
      `INSERT INTO project_teams (name, description, owner_id, crew_call_id, project_start, project_end, location)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [data.name, data.description || null, ownerId, data.crew_call_id || null,
       data.project_start || null, data.project_end || null, data.location || null]
    );
    const team = result.rows[0];

    // Add owner as first member
    const ownerInfo = await query(
      `SELECT full_name FROM users WHERE id = $1`, [ownerId]
    );
    await query(
      `INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)`,
      [team.id, ownerId, 'Producer / Owner']
    );

    // Add other members if provided
    if (data.member_ids && data.member_ids.length > 0) {
      for (const member of data.member_ids) {
        await query(
          `INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)
           ON CONFLICT (team_id, user_id) DO NOTHING`,
          [team.id, member.user_id, member.role]
        );

        // Notify each member
        notificationService.create({
          userId: member.user_id,
          type: 'rave_received',
          title: 'You\'re on a new team',
          body: `You're on "${data.name}". Open the team to see who's on it.`,
          data: { teamId: team.id, type: 'team_added' },
        }).catch(() => {});
      }
    }

    // Send system message to team chat
    await this.sendMessage(team.id, ownerId, `${ownerInfo.rows[0]?.full_name || 'Owner'} started the team.`, 'system');

    return team;
  }

  /**
   * Create a team directly from a crew call (all accepted applicants become members).
   */
  async createTeamFromCrewCall(ownerId: string, crewCallId: string, teamName: string) {
    // Get the crew call info
    const call = await query(
      `SELECT cc.*, ct.craft_name FROM crew_calls cc
       LEFT JOIN crafts_taxonomy ct ON ct.id = cc.target_craft_id
       WHERE cc.id = $1 AND cc.poster_id = $2`,
      [crewCallId, ownerId]
    );
    if (call.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call under your account.', 'NOT_FOUND');

    // Get all accepted applicants
    const accepted = await query(
      `SELECT cca.applicant_id, ct.craft_name
       FROM crew_call_applications cca
       JOIN users u ON u.id = cca.applicant_id
       LEFT JOIN user_profiles up ON up.user_id = cca.applicant_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       WHERE cca.crew_call_id = $1 AND cca.status = 'accepted'`,
      [crewCallId]
    );

    const members = accepted.rows.map((a) => ({
      user_id: a.applicant_id,
      role: a.craft_name || 'Crew',
    }));

    const team = await this.createTeam(ownerId, {
      name: teamName || call.rows[0].title,
      description: call.rows[0].description,
      crew_call_id: crewCallId,
      project_start: call.rows[0].start_date,
      project_end: call.rows[0].end_date,
      location: call.rows[0].location_city,
      member_ids: members,
    });

    // Mark crew call as filled
    await query(`UPDATE crew_calls SET status = 'FILLED', updated_at = NOW() WHERE id = $1`, [crewCallId]);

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
   * Send a message to the team group chat.
   */
  async sendMessage(teamId: string, senderId: string, messageText: string, messageType: string = 'text') {
    const result = await query(
      `INSERT INTO team_messages (team_id, sender_id, message_text, message_type)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [teamId, senderId, messageText, messageType]
    );

    const message = result.rows[0];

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
   * Get messages for a team group chat.
   */
  async getTeamMessages(teamId: string, userId: string, limit: number = 50, before?: string) {
    // Verify membership
    const membership = await query(
      `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
      [teamId, userId]
    );
    if (membership.rows.length === 0) throw new AppError(403, 'You\'re not on this team.', 'FORBIDDEN');

    let whereClause = 'WHERE tm.team_id = $1';
    const params: any[] = [teamId];

    if (before) {
      whereClause += ` AND tm.created_at < $${params.length + 1}`;
      params.push(before);
    }
    params.push(limit);

    const result = await query(
      `SELECT tm.*, u.full_name AS sender_name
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

    try {
      await query(
        `INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)`,
        [teamId, userId, role]
      );
    } catch (err: any) {
      if (err.code === '23505') throw new AppError(409, 'That person is already on the team.', 'DUPLICATE');
      throw err;
    }

    // Notify the new member
    notificationService.create({
      userId,
      type: 'rave_received',
      title: 'You\'re on a new team',
      body: `You're on "${team.rows[0].name}". Open the team to see who's on it.`,
      data: { teamId, type: 'team_added' },
    }).catch(() => {});

    // System message
    const newMember = await query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    await this.sendMessage(teamId, ownerId, `${newMember.rows[0]?.full_name} joined the team as ${role}`, 'system');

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

    await query(
      `UPDATE team_members SET status = 'left' WHERE team_id = $1 AND user_id = $2`,
      [teamId, userId]
    );

    const memberInfo = await query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    await this.sendMessage(teamId, requesterId, `${memberInfo.rows[0]?.full_name} left the team`, 'system');

    return { removed: true };
  }
}

export const teamService = new TeamService();
