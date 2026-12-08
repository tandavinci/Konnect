import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware';
import { uploadSingle, uploadMultiple, storeImage, detectImageType } from '../middleware/upload';
import { query } from '../config/database';
import { success } from '../utils/response';
import { AppError } from '../middleware/errorHandler';

const router = Router();

/**
 * POST /api/v1/upload/headshot
 * Upload a single profile headshot image.
 * Updates user_profiles.headshot_url with the file URL.
 */
router.post(
  '/headshot',
  authenticate,
  (req: Request, res: Response, next: NextFunction) => {
    uploadSingle(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new AppError(400, 'That file is over 5 MB. Pick a smaller one.', 'FILE_TOO_LARGE'));
        }
        return next(err);
      }
      next();
    });
  },
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        return next(new AppError(400, 'Choose a file to upload.', 'NO_FILE'));
      }

      const stored = await storeImage(req.user!.userId, req.file);
      const fileUrl = stored.url;

      // Update profile with new headshot
      await query(
        `INSERT INTO user_profiles (user_id, headshot_url)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET headshot_url = $2, updated_at = NOW()`,
        [req.user!.userId, fileUrl]
      );

      return success(res, {
        url: fileUrl,
        filename: stored.key,
        size: stored.size,
        mimetype: stored.mimetype,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/upload/portfolio
 * Upload multiple portfolio images (max 10 per request).
 * Appends to user_profiles.portfolio_urls JSONB array.
 */
router.post(
  '/portfolio',
  authenticate,
  (req: Request, res: Response, next: NextFunction) => {
    uploadMultiple(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new AppError(400, 'One of the files is over 5 MB. Pick smaller ones.', 'FILE_TOO_LARGE'));
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(new AppError(400, 'You can upload up to 10 files at a time.', 'TOO_MANY_FILES'));
        }
        return next(err);
      }
      next();
    });
  },
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        return next(new AppError(400, 'Choose at least one file to upload.', 'NO_FILE'));
      }

      // Reject the whole batch before storing anything if any file is not a real image
      if (files.some((file) => !detectImageType(file.buffer))) {
        return next(new AppError(400, 'One of the files is not a JPEG, PNG, WebP or GIF image.', 'INVALID_FILE_TYPE'));
      }
      const uploadedUrls: string[] = [];
      for (const file of files) {
        uploadedUrls.push((await storeImage(req.user!.userId, file)).url);
      }

      // Append new URLs to existing portfolio_urls JSONB
      await query(
        `INSERT INTO user_profiles (user_id, portfolio_urls)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET
           portfolio_urls = COALESCE(user_profiles.portfolio_urls, '[]'::jsonb) || $2::jsonb,
           updated_at = NOW()`,
        [req.user!.userId, JSON.stringify(uploadedUrls)]
      );

      return success(res, {
        urls: uploadedUrls,
        count: files.length,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
