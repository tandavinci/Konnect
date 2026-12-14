import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { crewCallService } from '../services/crewcall.service';
import { success, created } from '../utils/response';
import { parsePagination, paginatedResponse } from '../utils/pagination';
import {
  createCrewCallSchema,
  crewCallListQuerySchema,
  uuidIdParamsSchema,
  applicationIdParamsSchema,
  applyToCrewCallSchema,
  respondToApplicationSchema,
  updateCrewCallSchema,
  briefInitSchema,
  briefCompleteSchema,
} from '../validators/crewcall.validators';
import {
  addSkillSchema,
  addEquipmentSchema,
  setAvailabilitySchema,
  availableTodaySchema,
  skillIdParamsSchema,
  equipmentIdParamsSchema,
  availabilityIdParamsSchema,
} from '../validators/profile.validators';

const router = Router();

// Route order matters: every fixed path (/my/..., /profile/..., /applications/...)
// is declared before the /:id routes, or Express would treat "my" and "profile" as an id.

// ===== MY APPLICATIONS =====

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
router.post('/profile/skills', authenticate, validate(addSkillSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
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
router.delete('/profile/skills/:skillId', authenticate, validate(skillIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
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
router.post('/profile/equipment', authenticate, validate(addEquipmentSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const equipment = await crewCallService.addEquipment(req.user!.userId, req.body);
    return created(res, equipment);
  } catch (err) { next(err); }
});

/**
 * DELETE /api/v1/crew-calls/profile/equipment/:equipmentId
 * Remove equipment.
 */
router.delete('/profile/equipment/:equipmentId', authenticate, validate(equipmentIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await crewCallService.removeEquipment(req.user!.userId, req.params.equipmentId);
    return success(res, result);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/crew-calls/profile/availability
 * Set availability for a date range.
 */
router.post('/profile/availability', authenticate, validate(setAvailabilitySchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const availability = await crewCallService.setAvailability(req.user!.userId, req.body);
    return created(res, availability);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/profile/availability/today
 * Whether the signed-in user is Available Today (read live from the database).
 */
router.get('/profile/availability/today', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await crewCallService.getAvailableToday(req.user!.userId));
  } catch (err) { next(err); }
});
/**
 * PUT /api/v1/crew-calls/profile/availability/today
 * Toggle Available Today. Body: { available: boolean }
 */
router.put('/profile/availability/today', authenticate, validate(availableTodaySchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await crewCallService.setAvailableToday(req.user!.userId, req.body.available));
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/crew-calls/:id/dispatch
 * Emergency dispatch of an urgent call starting within 24 h to Available Today crew within 25 km. Poster only.
 */
router.post('/:id/dispatch', authenticate, validate(uuidIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await crewCallService.dispatchEmergency(req.user!.userId, req.params.id));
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

// ===== APPLICATIONS (respond) =====

/**
 * PATCH /api/v1/crew-calls/applications/:appId
 * Accept or reject a pending application (poster only).
 */
router.patch(
  '/applications/:appId',
  authenticate,
  validate(applicationIdParamsSchema, 'params'),
  validate(respondToApplicationSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await crewCallService.respondToApplication(req.params.appId, req.user!.userId, req.body.accept);
      return success(res, result);
    } catch (err) { next(err); }
  }
);

// ===== CREW CALLS =====

/**
 * POST /api/v1/crew-calls
 * Create a new Crew Call. Triggers matching + notifications.
 */
router.post('/', authenticate, validate(createCrewCallSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const crewCall = await crewCallService.createCrewCall(req.user!, req.body);
    return created(res, crewCall);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls
 * List open crew calls with optional filters.
 */
router.get('/', validate(crewCallListQuerySchema, 'query'), async (req: Request, res: Response, next: NextFunction) => {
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
router.get('/:id', validate(uuidIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const crewCall = await crewCallService.getCrewCallById(req.params.id);
    return success(res, crewCall);
  } catch (err) { next(err); }
});

/**
 * GET /api/v1/crew-calls/:id/matches
 * Matching candidates for a crew call. Poster only (403 for anyone else).
 */
router.get('/:id/matches', authenticate, validate(uuidIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const matches = await crewCallService.getMatchesForPoster(req.user!.userId, req.params.id);
    return success(res, matches);
  } catch (err) { next(err); }
});

/**
 * POST /api/v1/crew-calls/:id/apply
 * One-tap apply to a crew call.
 */
router.post(
  '/:id/apply',
  authenticate,
  validate(uuidIdParamsSchema, 'params'),
  validate(applyToCrewCallSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { day_rate, note, answers } = req.body;
      const application = await crewCallService.applyToCrewCall(req.user!.userId, req.params.id, day_rate, note, answers);
      return created(res, application);
    } catch (err) { next(err); }
  }
);

/**
 * POST /api/v1/crew-calls/:id/brief/init
 * Start a brief attachment upload (poster only). Returns a presigned POST for the private bucket.
 */
router.post('/:id/brief/init', authenticate, validate(uuidIdParamsSchema, 'params'), validate(briefInitSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return created(res, await crewCallService.briefInit(req.user!.userId, req.params.id, req.body));
  } catch (err) { next(err); }
});
/**
 * POST /api/v1/crew-calls/:id/brief/complete
 * Check the uploaded file's magic bytes and attach it to the call (poster only).
 */
router.post('/:id/brief/complete', authenticate, validate(uuidIdParamsSchema, 'params'), validate(briefCompleteSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { key, name, mime } = req.body;
    return created(res, await crewCallService.briefComplete(req.user!.userId, req.params.id, key, name, mime));
  } catch (err) { next(err); }
});
/**
 * GET /api/v1/crew-calls/:id/brief/url
 * Signed link (300 s) to the brief file for a signed-in user.
 */
router.get('/:id/brief/url', authenticate, validate(uuidIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await crewCallService.briefUrl(req.params.id));
  } catch (err) { next(err); }
});/**
 * GET /api/v1/crew-calls/:id/applications
 * Get all applications for a crew call (poster only).
 */
router.get('/:id/applications', authenticate, validate(uuidIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const applications = await crewCallService.getApplications(req.params.id, req.user!.userId);
    return success(res, applications);
  } catch (err) { next(err); }
});

/**
 * DELETE /api/v1/crew-calls/profile/availability/:availabilityId
 * Remove one availability entry.
 */
router.delete('/profile/availability/:availabilityId', authenticate, validate(availabilityIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await crewCallService.removeAvailability(req.user!.userId, req.params.availabilityId));
  } catch (err) { next(err); }
});

/**
 * PUT /api/v1/crew-calls/:id
 * Edit an open crew call (poster only).
 */
router.put('/:id', authenticate, validate(uuidIdParamsSchema, 'params'), validate(updateCrewCallSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await crewCallService.updateCrewCall(req.user!.userId, req.params.id, req.body));
  } catch (err) { next(err); }
});

/**
 * DELETE /api/v1/crew-calls/:id
 * Cancel an open crew call (poster only).
 */
router.delete('/:id', authenticate, validate(uuidIdParamsSchema, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await crewCallService.cancelCrewCall(req.user!.userId, req.params.id));
  } catch (err) { next(err); }
});

export default router;
