import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { requireVerified } from '../middleware/requireVerified';
import { consumeDaily } from '../middleware/redisRateLimit';
import { AppError } from '../middleware/errorHandler';
import { uploadPostImages } from '../middleware/upload';
import { postsService } from '../services/posts.service';
import {
  commentParams, createPostCommentSchema, createPostSchema, idParam, reportSchema,
} from '../validators/posts.validators';
import { parsePagination, paginatedResponse } from '../utils/pagination';
import { created, success } from '../utils/response';

const router = Router();

// Technical caps against bursts, not tier limits: showcase uploads stay unlimited per the access matrix.
const POSTS_PER_DAY = 30;
const POST_COMMENTS_PER_DAY = 60;
const REPORTS_PER_DAY = 30;

function parseImages(req: Request, res: Response, next: NextFunction) {
  uploadPostImages(req, res, (err: any) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(new AppError(400, 'One of the images is over 5 MB. Pick smaller ones.', 'FILE_TOO_LARGE'));
    if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
      return next(new AppError(400, 'You can attach up to 4 images.', 'TOO_MANY_FILES'));
    }
    next(err);
  });
}

/** POST /api/v1/posts  JSON or multipart (fields body, link_url, interest_ids, images x4). */
router.post('/', authenticate, parseImages, validate(createPostSchema), async (req: Request, res: Response, next: NextFunction) => {
  let undo: (() => Promise<void>) | null = null;
  try {
    undo = await consumeDaily('post_create', req.user!.userId, POSTS_PER_DAY, 'That is a lot of posts for one day. Try again tomorrow.');
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    return created(res, await postsService.create(req.user!.userId, req.body, files));
  } catch (err) {
    await undo?.().catch(() => {});
    next(err);
  }
});

router.get('/:id', authenticate, validate(idParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await postsService.get(req.params.id, req.user!.userId));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authenticate, validate(idParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await postsService.remove(req.params.id, req.user!.userId);
    return success(res, { removed: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/react', authenticate, validate(idParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await postsService.react(req.params.id, req.user!.userId));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/react', authenticate, validate(idParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await postsService.unreact(req.params.id, req.user!.userId));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/report', authenticate, validate(idParam, 'params'), validate(reportSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await consumeDaily('report', req.user!.userId, REPORTS_PER_DAY, 'You have sent a lot of reports today. Try again tomorrow.');
    return created(res, await postsService.report('post', req.params.id, req.user!.userId, req.body.reason));
  } catch (err) {
    next(err);
  }
});

// ----- comments: anyone logged in can read, only verified members can write -----

router.get('/:id/comments', authenticate, validate(idParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const p = parsePagination(req.query as { page?: string; limit?: string });
    const { data, total } = await postsService.listComments(req.params.id, p.limit, p.offset);
    return res.json({ data: paginatedResponse(data, total, p) });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/comments', authenticate, requireVerified, validate(idParam, 'params'), validate(createPostCommentSchema), async (req: Request, res: Response, next: NextFunction) => {
  let undo: (() => Promise<void>) | null = null;
  try {
    undo = await consumeDaily('post_comment', req.user!.userId, POST_COMMENTS_PER_DAY, 'That is a lot of comments for one day. Try again tomorrow.');
    return created(res, await postsService.addComment(req.params.id, req.user!.userId, req.body.body));
  } catch (err) {
    await undo?.().catch(() => {});
    next(err);
  }
});

router.delete('/:id/comments/:commentId', authenticate, validate(commentParams, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await postsService.removeComment(req.params.id, req.params.commentId, req.user!.userId);
    return success(res, { removed: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/comments/:commentId/report', authenticate, validate(commentParams, 'params'), validate(reportSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await consumeDaily('report', req.user!.userId, REPORTS_PER_DAY, 'You have sent a lot of reports today. Try again tomorrow.');
    return created(res, await postsService.report('post_comment', req.params.commentId, req.user!.userId, req.body.reason));
  } catch (err) {
    next(err);
  }
});

export default router;
