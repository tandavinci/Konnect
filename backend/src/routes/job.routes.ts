import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { jobService } from '../services/job.service';
import {
  createJobSchema,
  updateJobSchema,
  addCommentSchema,
  jobIdParamsSchema,
  commentIdParamsSchema,
  jobListQuerySchema,
} from '../validators/job.validators';
import { success, created } from '../utils/response';
import { parsePagination, paginatedResponse } from '../utils/pagination';

const router = Router();

/**
 * POST /api/v1/jobs
 * Create a new job posting. Shield check enforced.
 */
router.post(
  '/',
  authenticate,
  validate(createJobSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const job = await jobService.createJob(req.user!, req.body);
      return created(res, job);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/jobs
 * List all job postings with pagination and filters.
 * Query: ?page=1&limit=20&craft_id=3&status=OPEN&poster_id=uuid
 */
router.get(
  '/',
  validate(jobListQuerySchema, 'query'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pagination = parsePagination(req.query as any);
      const filters = {
        craft_id: req.query.craft_id ? parseInt(req.query.craft_id as string, 10) : undefined,
        status: req.query.status as string | undefined,
        poster_id: req.query.poster_id as string | undefined,
      };

      const { data, total } = await jobService.getJobs(pagination, filters);
      return success(res, paginatedResponse(data, total, pagination));
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/jobs/:jobId
 * Get full details for a single job posting.
 */
router.get(
  '/:jobId',
  validate(jobIdParamsSchema, 'params'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const job = await jobService.getJobById(req.params.jobId);
      return success(res, job);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/jobs/:jobId
 * Update a job posting (poster only).
 */
router.patch(
  '/:jobId',
  authenticate,
  validate(jobIdParamsSchema, 'params'),
  validate(updateJobSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const job = await jobService.updateJob(req.params.jobId, req.user!.userId, req.body);
      return success(res, job);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/jobs/:jobId/comments
 * Add a public pitch comment to a job posting. Daily limit enforced.
 */
router.post(
  '/:jobId/comments',
  authenticate,
  validate(jobIdParamsSchema, 'params'),
  validate(addCommentSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const comment = await jobService.addComment(req.user!, req.params.jobId, req.body.comment_text);
      return created(res, comment);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/jobs/:jobId/comments
 * Get all public pitch comments for a job with commenter badges.
 */
router.get(
  '/:jobId/comments',
  validate(jobIdParamsSchema, 'params'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pagination = parsePagination(req.query as any);
      const { data, total } = await jobService.getComments(req.params.jobId, pagination);
      return success(res, paginatedResponse(data, total, pagination));
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/jobs/:jobId/comments/:commentId
 * Delete a comment (commenter or job poster only).
 */
router.delete(
  '/:jobId/comments/:commentId',
  authenticate,
  validate(commentIdParamsSchema, 'params'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await jobService.deleteComment(req.params.commentId, req.user!.userId);
      return success(res, result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
