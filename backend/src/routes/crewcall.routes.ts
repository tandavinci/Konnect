import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware';
import { crewCallService } from '../services/crewcall.service';
import { success, created } from '../utils/response';
import { parsePagination, paginatedResponse } from '../utils/pagination';

const router = Router();

// ===== CREW CALLS =====

/**
 * POST /api/v1/crew-calls
 * Create a new Crew Call. Triggers matching + notifications.
 */
router.post('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const crewCall = await crewCallService.createCrewCall(req.user!, req.body);
    return created(res, crewCall);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls
 * List open crew calls with optional filters.
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pagination = parsePagination(req.query as any);
    const filters = {
      craft_id: req.query.craft_id ? parseInt(req.query.craft_id as string, 10) : undefined,
      city: req.query.city as string | undefined,
      urgency: req.query.urgency as string | undefined,
    };
    const { data, total } = await crewCallService.getCrewCalls(pagination, filters);
    return success(res, paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/:id
 * Get full details for a crew call.
 */
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const crewCall = await crewCallService.getCrewCallById(req.params.id);
    return success(res, crewCall);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/:id/matches
 * Get matching candidates for a crew call (poster only preview).
 */
router.get('/:id/matches', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const matches = await crewCallService.findMatchingCandidates(req.params.id);
    return success(res, matches);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/crew-calls/:id/apply
 * One-tap apply to a crew call.
 */
router.post('/:id/apply', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { day_rate, note } = req.body;
    const application = await crewCallService.applyToCrewCall(req.user!.userId, req.params.id, day_rate, note);
    return created(res, application);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/:id/applications
 * Get all applications for a crew call (poster only).
 */
router.get('/:id/applications', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const applications = await crewCallService.getApplications(req.params.id, req.user!.userId);
    return success(res, applications);
  } catch (err) { next(err); }
});

/**
 * PATCH /api/v1/crew-calls/applications/:appId
 * Accept or reject an application.
 */
router.patch('/applications/:appId', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { accept } = req.body; // boolean
    const result = await crewCallService.respondToApplication(req.params.appId, req.user!.userId, accept);
    return success(res, result);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/my/applications
 * Get crew calls the current user has applied to.
 */
router.get('/my/applications', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const applications = await crewCallService.getMyApplications(req.user!.userId);
    return success(res, applications);
  } catch (err) { next(err); }
});

// ===== USER SKILLS & EQUIPMENT =====

/**
 * GET /api/v1/crew-calls/profile/skills
 * Get current user's skills.
 */
router.get('/profile/skills', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const skills = await crewCallService.getUserSkills(req.user!.userId);
    return success(res, skills);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/crew-calls/profile/skills
 * Add a skill tag.
 */
router.post('/profile/skills', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { skill_name, category } = req.body;
    const skill = await crewCallService.addSkill(req.user!.userId, skill_name, category);
    return created(res, skill);
  } catch (err) { next(err); }
});

/**
 * DELETE /api/v1/crew-calls/profile/skills/:skillId
 * Remove a skill tag.
 */
router.delete('/profile/skills/:skillId', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await crewCallService.removeSkill(req.user!.userId, req.params.skillId);
    return success(res, result);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/profile/equipment
 * Get current user's equipment.
 */
router.get('/profile/equipment', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const equipment = await crewCallService.getUserEquipment(req.user!.userId);
    return success(res, equipment);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/crew-calls/profile/equipment
 * Add equipment.
 */
router.post('/profile/equipment', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const equipment = await crewCallService.addEquipment(req.user!.userId, req.body);
    return created(res, equipment);
  } catch (err) { next(err); }
});

/**
 * DELETE /api/v1/crew-calls/profile/equipment/:equipmentId
 * Remove equipment.
 */
router.delete('/profile/equipment/:equipmentId', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await crewCallService.removeEquipment(req.user!.userId, req.params.equipmentId);
    return success(res, result);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/crew-calls/profile/availability
 * Set availability for a date range.
 */
router.post('/profile/availability', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const availability = await crewCallService.setAvailability(req.user!.userId, req.body);
    return created(res, availability);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/profile/availability
 * Get current user's availability.
 */
router.get('/profile/availability', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const availability = await crewCallService.getUserAvailability(req.user!.userId);
    return success(res, availability);
  } catch (err) { next(err); }
});

export default router;
