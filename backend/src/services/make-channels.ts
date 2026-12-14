import type { PoolClient } from 'pg';
import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { getIO } from './chat.service';

/**
 * Create the six starter channels for a new team, inside the caller's transaction:
 * #general, the read-only #general-announcements (slug stays "announcements") and four department channels.
 */
export async function createDefaultChannels(client: PoolClient, teamId: string, createdBy: string | null): Promise<void> {
  await client.query(
    `INSERT INTO make_channels (team_id, slug, name, kind, is_readonly, allowed_departments, created_by) VALUES
       ($1, 'general', 'general', 'general', false, '{}', $2),
       ($1, 'announcements', 'general-announcements', 'announcements', true, '{}', $2),
       ($1, 'call-sheets-and-locations', 'call-sheets-and-locations', 'department', false, '{}', $2),
       ($1, 'camera-and-lighting', 'camera-and-lighting', 'department', false, ARRAY['Camera'], $2),
       ($1, 'sound-and-art', 'sound-and-art', 'department', false, ARRAY['Sound', 'Art'], $2),
       ($1, 'dailies-and-files', 'dailies-and-files', 'department', false, '{}', $2)
     ON CONFLICT (team_id, slug) DO NOTHING`,
    [teamId, createdBy]
  );
}
/** Tell open Make screens on this team to refresh. Never throws. */
export function emitMakeEvent(teamId: string, type: string, id: string): void {
  try {
    getIO().to(`team:${teamId}`).emit('make_event', { type, id, team_id: teamId });
  } catch {
    // Socket server not running (tests, scripts): nothing to refresh.
  }
}

export interface ChannelRow {
  id: string;
  team_id: string;
  slug: string;
  name: string;
  kind: 'general' | 'announcements' | 'department' | 'custom';
  is_readonly: boolean;
  allowed_departments: string[];
  archived_at: string | null;
}

/**
 * Find the channel a message goes to. Without a channelId it is the team's #general,
 * which is created on the spot for a team that predates Make, so old clients keep working.
 * A channel from another team is reported as not found.
 */
export async function resolveChannel(teamId: string, channelId?: string | null): Promise<ChannelRow> {
  if (channelId) {
    const r = await query(`SELECT * FROM make_channels WHERE id = $1 AND team_id = $2`, [channelId, teamId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that channel.', 'NOT_FOUND');
    return r.rows[0];
  }
  await query(
    `INSERT INTO make_channels (team_id, slug, name, kind) VALUES ($1, 'general', 'general', 'general')
     ON CONFLICT (team_id, slug) DO NOTHING`,
    [teamId]
  );
  const r = await query(`SELECT * FROM make_channels WHERE team_id = $1 AND slug = 'general'`, [teamId]);
  return r.rows[0];
}

