import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { locationService } from '../services/location.service';
import {
  setHomeLocationSchema,
  updateLiveLocationSchema,
  nearbyQuerySchema,
  citySearchQuerySchema,
} from '../validators/location.validators';
import { success } from '../utils/response';
import { parsePagination, paginatedResponse } from '../utils/pagination';

const router = Router();

/**
 * PUT /api/v1/location/home
 * Set or update home location (onboarding phase).
 */
router.put(
  '/home',
  authenticate,
  validate(setHomeLocationSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const location = await locationService.setHomeLocation(req.user!.userId, req.body);
      return success(res, location);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PUT /api/v1/location/live
 * Update live GPS coordinates (called periodically from mobile).
 */
router.put(
  '/live',
  authenticate,
  validate(updateLiveLocationSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { latitude, longitude } = req.body;
      const location = await locationService.updateLiveLocation(req.user!.userId, latitude, longitude);
      return success(res, location);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/location/live
 * Opt out of live discovery: clears stored GPS coordinates.
 */
router.delete(
  '/live',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      return success(res, await locationService.clearLiveLocation(req.user!.userId));
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/me
 * Get current user's location info.
 */
router.get(
  '/me',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const location = await locationService.getUserLocation(req.user!.userId);
      return success(res, location);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/nearby
 * Find nearby filmmakers within a radius using live GPS.
 * Query: ?latitude=19.076&longitude=72.877&radius_km=25&craft_id=3&page=1&limit=20
 */
router.get(
  '/nearby',
  authenticate,
  validate(nearbyQuerySchema, 'query'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const latitude = parseFloat(req.query.latitude as string);
      const longitude = parseFloat(req.query.longitude as string);
      const radiusKm = parseFloat((req.query.radius_km as string) || '25');
      const craftId = req.query.craft_id ? parseInt(req.query.craft_id as string, 10) : undefined;
      const pagination = parsePagination(req.query as any);

      const { data, total } = await locationService.findNearby(latitude, longitude, radiusKm, pagination, craftId, {
        tier: req.query.package_tier as string | undefined,
        maxDayRate: req.query.max_day_rate ? parseInt(req.query.max_day_rate as string, 10) : undefined,
      });
      return success(res, {
        ...paginatedResponse(data, total, pagination),
        search: { latitude, longitude, radius_km: radiusKm },
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/search
 * Search filmmakers by city/state (static location browse).
 * Query: ?city=Mumbai&state=Maharashtra&craft_id=3&page=1&limit=20
 */
router.get(
  '/search',
  validate(citySearchQuerySchema, 'query'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pagination = parsePagination(req.query as any);
      const filters = {
        city: req.query.city as string | undefined,
        state: req.query.state as string | undefined,
        craftId: req.query.craft_id ? parseInt(req.query.craft_id as string, 10) : undefined,
      };

      const { data, total } = await locationService.searchByCity(pagination, filters);
      return success(res, paginatedResponse(data, total, pagination));
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/hubs
 * Get popular film hub cities for onboarding dropdown.
 */
router.get(
  '/hubs',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const hubs = await locationService.getFilmHubs();
      return success(res, hubs);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
