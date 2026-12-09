import { Request, Response, NextFunction } from 'express';
import { query } from '../config/database';
import { AppError } from './errorHandler';

/**
 * Live check against team_members. Never reads membership from the JWT.
 * Throws 403 "You're not on this team." for anyone who is not an active member.
 */
export async function requireActiveMember(teamId: string, userId: string): Promise<void> {
  const membership = await query(
    `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
    [teamId, userId]
  );
  if (membership.rows.length === 0) throw new AppError(403, 'You\'re not on this team.', 'FORBIDDEN');
}

/** Owner of the team (project_teams.owner_id), after the active-member check. */
export async function requireTeamOwner(teamId: string, userId: string, message: string): Promise<void> {
  await requireActiveMember(teamId, userId);
  const team = await query(`SELECT owner_id FROM project_teams WHERE id = $1`, [teamId]);
  if (team.rows.length === 0) throw new AppError(404, 'We couldn\'t find that team.', 'NOT_FOUND');
  if (team.rows[0].owner_id !== userId) throw new AppError(403, message, 'FORBIDDEN');
}

/** Express middleware: caller must be an active member of req.params.teamId. */
export async function requireTeamMember(req: Request, _res: Response, next: NextFunction) {
  try {
    await requireActiveMember(req.params.teamId, req.user!.userId);
    next();
  } catch (err) {
    next(err);
  }
}
