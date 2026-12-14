import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import {
  teamIdParamsSchema,
  teamMemberParamsSchema,
  teamMessageParamsSchema,
  createTeamSchema,
  createTeamFromCrewCallSchema,
  teamMessageSchema,
  teamMessagesQuerySchema,
  addTeamMemberSchema,
} from '../validators/team.validators';
import { teamService } from '../services/team.service';
import { success, created } from '../utils/response';

const router = Router();

/**
 * POST /api/v1/teams
 * Create a new project team.
 */
router.post('/', authenticate, validate(createTeamSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const team = await teamService.createTeam(req.user!.userId, req.body);
    return created(res, team);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/teams/from-crew-call
 * Create a team from accepted crew call applicants.
 */
router.post('/from-crew-call', authenticate, validate(createTeamFromCrewCallSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { crew_call_id, team_name } = req.body;
    const team = await teamService.createTeamFromCrewCall(req.user!.userId, crew_call_id, team_name);
    return created(res, team);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/teams
 * Get all teams the current user is a member of.
 */
router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const teams = await teamService.getUserTeams(req.user!.userId);
    return success(res, teams);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/teams/:teamId
 * Get team details with member list.
 */
router.get('/:teamId', authenticate, validate(teamIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const team = await teamService.getTeamDetails(req.params.teamId, req.user!.userId);
    return success(res, team);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/teams/:teamId/messages
 * Get group chat messages for a team.
 */
router.get('/:teamId/messages', authenticate, validate(teamIdParamsSchema, 'params'), validate(teamMessagesQuerySchema, 'query'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(100, parseInt((req.query.limit as string) || '50', 10));
    const before = req.query.before as string | undefined;
    const messages = await teamService.getTeamMessages(req.params.teamId, req.user!.userId, limit, before, req.query.channel_id as string | undefined);
    return success(res, messages);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/teams/:teamId/messages
 * Send a message to the team group chat.
 */
router.post('/:teamId/messages', authenticate, validate(teamIdParamsSchema, 'params'), validate(teamMessageSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const message = await teamService.sendMessage(req.params.teamId, req.user!.userId, req.body.message_text, req.body.channel_id);
    return created(res, message);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/teams/:teamId/messages/:messageId/ack
 * Acknowledge a call-sheet card. Idempotent; members only.
 */
router.post('/:teamId/messages/:messageId/ack', authenticate, validate(teamMessageParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await teamService.ackMessage(req.params.teamId, req.user!.userId, req.params.messageId);
    return success(res, result);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/teams/:teamId/members
 * Add a member to the team (owner only).
 */
router.post('/:teamId/members', authenticate, validate(teamIdParamsSchema, 'params'), validate(addTeamMemberSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { user_id, role } = req.body;
    const result = await teamService.addMember(req.params.teamId, req.user!.userId, user_id, role || 'Crew');
    return created(res, result);
  } catch (err) { next(err); }
});

/**
 * DELETE /api/v1/teams/:teamId/members/:userId
 * Remove a member or leave the team.
 */
router.delete('/:teamId/members/:userId', authenticate, validate(teamMemberParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await teamService.removeMember(req.params.teamId, req.user!.userId, req.params.userId);
    return success(res, result);
  } catch (err) { next(err); }
});

export default router;
