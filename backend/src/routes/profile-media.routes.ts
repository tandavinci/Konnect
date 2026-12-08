import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { consumeDaily, redisRateLimit } from '../middleware/redisRateLimit';
import { AppError } from '../middleware/errorHandler';
import { uploadSingle } from '../middleware/upload';
import { profileMediaService } from '../services/profile-media.service';
import { slotParam, videoCompleteSchema, videoInitSchema } from '../validators/profile-media.validators';
import { created, success } from '../utils/response';

const router = Router();

const VIDEO_INITS_PER_DAY = 5;
const STILLS_PER_DAY = 30;

function parseFile(req: Request, res: Response, next: NextFunction) {
  uploadSingle(req, res, (err: any) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(new AppError(400, 'That photo is over 5 MB. Pick a smaller one.', 'FILE_TOO_LARGE'));
    if (err.code === 'LIMIT_UNEXPECTED_FILE') return next(new AppError(400, 'Send one photo in the "file" field.', 'INVALID_FILE_TYPE'));
    next(err);
  });
}

/** GET /api/v1/profile-media  The caller's media, in slot order. */
router.get('/', authenticate, async (req, res, next) => {
  try {
    return success(res, await profileMediaService.list(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/profile-media/stills/:slot  multipart field "file". JPEG, PNG or WebP only. */
router.post('/stills/:slot', authenticate, validate(slotParam, 'params'), parseFile, async (req, res, next) => {
  let undo: (() => Promise<void>) | null = null;
  try {
    undo = await consumeDaily('profile_still', req.user!.userId, STILLS_PER_DAY, 'That is a lot of photo changes for one day. Try again tomorrow.');
    const slot = Number(req.params.slot);
    return created(res, await profileMediaService.putStill(req.user!.userId, slot, req.file));
  } catch (err) {
    await undo?.().catch(() => {});
    next(err);
  }
});

/** POST /api/v1/profile-media/video/init  { mime, bytes }  Returns a presigned POST for the private bucket. */
router.post('/video/init', authenticate, validate(videoInitSchema), async (req, res, next) => {
  let undo: (() => Promise<void>) | null = null;
  try {
    undo = await consumeDaily('video_init', req.user!.userId, VIDEO_INITS_PER_DAY, 'You have started 5 video uploads today. Try again tomorrow.');
    return created(res, await profileMediaService.videoInit(req.user!.userId, req.body.mime, req.body.bytes));
  } catch (err) {
    await undo?.().catch(() => {});
    next(err);
  }
});

// Each complete call runs ffprobe and ffmpeg, so it also gets a short per-user window on top of the media semaphore.
const completeLimiter = redisRateLimit({
  name: 'video_complete', windowMs: 60_000, max: 10, message: 'Too many checks at once. Wait a minute and try again.',
  keyBy: (req) => req.user!.userId,
});

/** POST /api/v1/profile-media/video/complete  { key }  Checks the upload and fills slot 4. */
router.post('/video/complete', authenticate, completeLimiter, validate(videoCompleteSchema), async (req, res, next) => {
  try {
    return created(res, await profileMediaService.videoComplete(req.user!.userId, req.body.key));
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/v1/profile-media/:slot */
router.delete('/:slot', authenticate, validate(slotParam, 'params'), async (req, res, next) => {
  try {
    await profileMediaService.remove(req.user!.userId, Number(req.params.slot));
    return success(res, { removed: true });
  } catch (err) {
    next(err);
  }
});

export default router;
