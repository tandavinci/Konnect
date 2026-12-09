import { Router } from 'express';
import { authenticate, validate } from '../middleware';
import { redisRateLimit } from '../middleware/redisRateLimit';
import { calendarService } from '../services/calendar.service';
import { config } from '../config';
import { calendarCallbackQuery, calendarConnectSchema } from '../validators/make.validators';
import { success } from '../utils/response';

const router = Router();

function page(ok: boolean): string {
  const msg = ok ? 'Google Calendar is connected. You can close this tab and go back to Konnect.' : 'We could not connect Google Calendar. Go back to Konnect and try again.';
  return `<!doctype html><meta charset="utf-8"><title>Konnect</title><body style="font-family:sans-serif;padding:2rem"><p>${msg}</p></body>`;
}

/**
 * GET /api/v1/calendar/google/callback
 * Google redirects the browser here. No Bearer header: the user is identified by the one-use state saved in Redis.
 */
router.get('/google/callback', validate(calendarCallbackQuery, 'query'), async (req, res, next) => {
  try {
    const { code, state, error } = req.query as { code?: string; state?: string; error?: string };
    if (error || !code || !state) return res.status(400).type('html').send(page(false));
    const out = await calendarService.handleCallback(code, state);
    if (out.returnTo === 'web') {
      const origin = config.corsOrigins[0];
      return res.redirect(`${origin}/settings?calendar=${out.ok ? 'connected' : 'failed'}`);
    }
    return res.type('html').send(page(out.ok));
  } catch (err) {
    next(err);
  }
});

router.use(authenticate);
router.use(redisRateLimit({
  name: 'calendar', windowMs: 60_000, max: 30,
  message: 'Too many calendar requests. Wait a minute and try again.',
  keyBy: (req) => req.user!.userId,
}));

router.get('/status', async (req, res, next) => {
  try { success(res, await calendarService.status(req.user!.userId)); } catch (err) { next(err); }
});

router.post('/google/connect', validate(calendarConnectSchema), async (req, res, next) => {
  try { success(res, await calendarService.connectUrl(req.user!.userId, req.body.return_to || 'web')); } catch (err) { next(err); }
});

router.delete('/google', async (req, res, next) => {
  try { success(res, await calendarService.disconnect(req.user!.userId)); } catch (err) { next(err); }
});

export default router;
