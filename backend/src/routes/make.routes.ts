import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { redisRateLimit } from '../middleware/redisRateLimit';
import { makeService } from '../services/make.service';
import { teamService } from '../services/team.service';
import { teamMessageSchema } from '../validators/team.validators';
import {
  callSheetSchema, callsQuery, createCallSchema, createChannelSchema, createShootDaySchema, createTaskSchema,
  fileCompleteSchema, fileInitSchema, filesQuery, icsQuery, messagesQuery, tasksQuery,
  teamDayParams, teamItemParams, teamParams, updateCallSchema, updateShootDaySchema, updateTaskSchema,
} from '../validators/make.validators';
import { created, success } from '../utils/response';
import { z } from 'zod';

const router = Router();
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};
const me = (req: Request) => req.user!.userId;

/**
 * GET /api/v1/make/ics/:callId?u&exp&sig
 * Signed 5-minute download link made by POST .../ics-link. No Bearer header, so it is
 * registered before authenticate. Membership is checked live when the file is fetched.
 */
router.get('/ics/:callId', validate(z.object({ callId: z.string().uuid() }), 'params'), validate(icsQuery, 'query'),
  wrap(async (req, res) => {
    const ics = await makeService.icsFromSignedLink(req.params.callId, String(req.query.u), Number(req.query.exp), String(req.query.sig));
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="konnect-call.ics"');
    res.send(ics);
  })
);

router.use(authenticate);
// Per signed-in user, fail closed when Redis is down.
router.use(redisRateLimit({
  name: 'make', windowMs: 60_000, max: 300,
  message: 'You are going fast. Wait a minute and try again.',
  keyBy: (req) => req.user!.userId,
}));

const T = '/teams/:teamId';
const team = validate(teamParams, 'params');
const item = validate(teamItemParams, 'params');

// Channels and messages
router.get(`${T}/channels`, team, wrap(async (req, res) => { success(res, await makeService.listChannels(req.params.teamId, me(req))); }));
router.post(`${T}/channels`, team, validate(createChannelSchema), wrap(async (req, res) => {
  created(res, await makeService.createChannel(req.params.teamId, me(req), req.body.name));
}));
router.post(`${T}/channels/:id/read`, item, wrap(async (req, res) => { success(res, await makeService.markRead(req.params.teamId, me(req), req.params.id)); }));
router.get(`${T}/messages`, team, validate(messagesQuery, 'query'), wrap(async (req, res) => {
  const limit = Math.min(100, parseInt((req.query.limit as string) || '50', 10));
  success(res, await teamService.getTeamMessages(req.params.teamId, me(req), limit, req.query.before as string | undefined, req.query.channel_id as string | undefined));
}));
router.post(`${T}/messages`, team, validate(teamMessageSchema), wrap(async (req, res) => {
  created(res, await teamService.sendMessage(req.params.teamId, me(req), req.body.message_text, req.body.channel_id));
}));

// Tasks
router.get(`${T}/tasks`, team, validate(tasksQuery, 'query'), wrap(async (req, res) => { success(res, await makeService.listTasks(req.params.teamId, me(req), req.query as any)); }));
router.post(`${T}/tasks`, team, validate(createTaskSchema), wrap(async (req, res) => { created(res, await makeService.createTask(req.params.teamId, me(req), req.body)); }));
router.patch(`${T}/tasks/:id`, item, validate(updateTaskSchema), wrap(async (req, res) => { success(res, await makeService.updateTask(req.params.teamId, me(req), req.params.id, req.body)); }));
router.delete(`${T}/tasks/:id`, item, wrap(async (req, res) => { success(res, await makeService.deleteTask(req.params.teamId, me(req), req.params.id)); }));

// Shoot days and call sheets
router.get(`${T}/shoot-days`, team, wrap(async (req, res) => { success(res, await makeService.listShootDays(req.params.teamId, me(req))); }));
router.post(`${T}/shoot-days`, team, validate(createShootDaySchema), wrap(async (req, res) => { created(res, await makeService.createShootDay(req.params.teamId, me(req), req.body)); }));
router.patch(`${T}/shoot-days/:id`, item, validate(updateShootDaySchema), wrap(async (req, res) => { success(res, await makeService.updateShootDay(req.params.teamId, me(req), req.params.id, req.body)); }));
router.delete(`${T}/shoot-days/:id`, item, wrap(async (req, res) => { success(res, await makeService.deleteShootDay(req.params.teamId, me(req), req.params.id)); }));
router.get(`${T}/shoot-days/:dayId/call-sheet`, validate(teamDayParams, 'params'), wrap(async (req, res) => {
  success(res, await makeService.getCallSheetForDay(req.params.teamId, me(req), req.params.dayId));
}));
router.put(`${T}/shoot-days/:dayId/call-sheet`, validate(teamDayParams, 'params'), validate(callSheetSchema), wrap(async (req, res) => {
  success(res, await makeService.saveCallSheet(req.params.teamId, me(req), req.params.dayId, req.body));
}));
router.get(`${T}/call-sheets`, team, wrap(async (req, res) => { success(res, await makeService.listCallSheets(req.params.teamId, me(req))); }));
router.get(`${T}/call-sheets/:id`, item, wrap(async (req, res) => { success(res, await makeService.getCallSheet(req.params.teamId, me(req), req.params.id)); }));
router.post(`${T}/call-sheets/:id/publish`, item, wrap(async (req, res) => { success(res, await makeService.publishCallSheet(req.params.teamId, me(req), req.params.id)); }));

// Files (private bucket, signed reads)
router.get(`${T}/files`, team, validate(filesQuery, 'query'), wrap(async (req, res) => { success(res, await makeService.listFiles(req.params.teamId, me(req), req.query.channel_id as string | undefined)); }));
router.post(`${T}/files/init`, team, validate(fileInitSchema), wrap(async (req, res) => { created(res, await makeService.fileInit(req.params.teamId, me(req), req.body)); }));
router.post(`${T}/files/complete`, team, validate(fileCompleteSchema), wrap(async (req, res) => { created(res, await makeService.fileComplete(req.params.teamId, me(req), req.body.file_id)); }));
router.get(`${T}/files/:id/url`, item, wrap(async (req, res) => { success(res, await makeService.fileUrl(req.params.teamId, me(req), req.params.id)); }));
router.delete(`${T}/files/:id`, item, wrap(async (req, res) => { success(res, await makeService.deleteFile(req.params.teamId, me(req), req.params.id)); }));

// Calls: scheduling only
router.get(`${T}/calls`, team, validate(callsQuery, 'query'), wrap(async (req, res) => { success(res, await makeService.listCalls(req.params.teamId, me(req), req.query.upcoming as string | undefined)); }));
router.post(`${T}/calls`, team, validate(createCallSchema), wrap(async (req, res) => { created(res, await makeService.createCall(req.params.teamId, me(req), req.body)); }));
router.patch(`${T}/calls/:id`, item, validate(updateCallSchema), wrap(async (req, res) => { success(res, await makeService.updateCall(req.params.teamId, me(req), req.params.id, req.body)); }));
router.delete(`${T}/calls/:id`, item, wrap(async (req, res) => { success(res, await makeService.cancelCall(req.params.teamId, me(req), req.params.id)); }));
router.get(`${T}/calls/:id/ics`, item, wrap(async (req, res) => {
  const ics = await makeService.icsFor(req.params.teamId, me(req), req.params.id);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="konnect-call.ics"');
  res.send(ics);
}));
router.post(`${T}/calls/:id/ics-link`, item, wrap(async (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  success(res, await makeService.icsLink(req.params.teamId, me(req), req.params.id, base));
}));

export default router;
