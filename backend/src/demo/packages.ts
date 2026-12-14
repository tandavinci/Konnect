/**
 * Demo mode: crew packages (rate-card tiers) and package invites. In memory, stateful until restart.
 * Response shapes match the real API; backend/test/demo-parity.test.ts compares them.
 */
import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { validate } from '../middleware/validate';
import { createPackageSchema, updatePackageSchema, packageIdParam, userIdParam, inviteSchema } from '../validators/package.validators';
import { demoUsers } from './data';

export interface PackagesContext {
  requireUser: (req: Request, res: Response) => any;
  notify: (userId: string, type: string, title: string, body: string, data: Record<string, unknown>) => void;
  calls: () => any[];
}

const TIER_LABEL: Record<string, string> = { crew_only: 'Crew Only', crew_core_kit: 'Crew + Core Kit', full_turnkey: 'Full Turnkey Unit' };
const TIER_ORDER = ['crew_only', 'crew_core_kit', 'full_turnkey'];
const MAX_PACKAGES = 3;
const INVITES_PER_DAY = 20;

interface DemoPackage {
  id: string; user_id: string; title: string; tier_type: string; day_rate: number; shift_hours: number;
  gear_included: string[]; deliverables: string | null; created_at: string;
}

const mk = (n: number, userIdx: number, title: string, tier_type: string, day_rate: number, gear_included: string[], deliverables: string | null): DemoPackage => ({
  id: `00000000-0000-4000-8000-0000000000b${n}`, user_id: demoUsers[userIdx].id, title, tier_type, day_rate, shift_hours: 12,
  gear_included, deliverables, created_at: new Date('2026-07-01').toISOString(),
});

// Seeded for the DOP (index 1) and the sound recordist (index 5)
export const demoPackages: DemoPackage[] = [
  mk(1, 1, 'DOP, own hands only', 'crew_only', 18000, [], null),
  mk(2, 1, 'DOP + RED Komodo and Cooke primes', 'crew_core_kit', 42000, ['RED Komodo', 'Cooke S4/i primes set', 'Wireless monitor'], 'Daily camera reports'),
  mk(3, 1, 'Full camera unit', 'full_turnkey', 85000, ['RED Komodo', 'Cooke S4/i primes set', 'Follow focus', 'Matte box', '2 camera assistants'], 'Rushes on SSD each night'),
  mk(4, 5, 'Sound recordist', 'crew_only', 9000, [], null),
  mk(5, 5, 'Sound + mixer kit', 'crew_core_kit', 16000, ['Sound Devices 833', '2 wireless lavs', 'Boom and blimp'], 'Sound reports and iso tracks'),
];

interface DemoInvite { id: string; package_id: string; from_user_id: string; to_user_id: string; crew_call_id: string | null; message: string | null; status: string; created_at: string }
const demoPackageInvites: DemoInvite[] = [];
const inviteCounts = new Map<string, number>();

const sorted = (userId: string) =>
  demoPackages.filter((p) => p.user_id === userId).sort((a, b) => TIER_ORDER.indexOf(a.tier_type) - TIER_ORDER.indexOf(b.tier_type));

/** Packages in the shape the nearby search returns. */
export function packageSummaries(userId: string) {
  return demoPackages
    .filter((p) => p.user_id === userId)
    .sort((a, b) => a.day_rate - b.day_rate)
    .map((p) => ({ id: p.id, tier_type: p.tier_type, day_rate: p.day_rate, shift_hours: p.shift_hours, title: p.title }));
}

export function matchesPackageFilter(userId: string, tier?: string, maxDayRate?: number): boolean {
  if (!tier && maxDayRate === undefined) return true;
  return demoPackages.some((p) => p.user_id === userId && (!tier || p.tier_type === tier) && (maxDayRate === undefined || p.day_rate <= maxDayRate));
}

export function mountPackageRoutes(router: Router, ctx: PackagesContext): void {
  const err = (res: Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });

  router.get('/packages/user/:userId', validate(userIdParam, 'params'), (req: Request, res: Response) => {
    if (!ctx.requireUser(req, res)) return;
    res.json({ data: sorted(req.params.userId) });
  });
  router.get('/packages/mine', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    res.json({ data: sorted(user.id) });
  });
  router.post('/packages', validate(createPackageSchema, 'body'), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    if (demoPackages.filter((p) => p.user_id === user.id).length >= MAX_PACKAGES) return err(res, 400, 'PACKAGE_LIMIT', `You can publish up to ${MAX_PACKAGES} packages.`);
    if (demoPackages.some((p) => p.user_id === user.id && p.tier_type === req.body.tier_type)) {
      return err(res, 409, 'DUPLICATE_TIER', `You already have a ${TIER_LABEL[req.body.tier_type]} package. Edit it instead.`);
    }
    const pkg: DemoPackage = {
      id: randomUUID(), user_id: user.id, title: req.body.title, tier_type: req.body.tier_type, day_rate: req.body.day_rate,
      shift_hours: req.body.shift_hours ?? 12, gear_included: req.body.gear_included ?? [], deliverables: req.body.deliverables ?? null,
      created_at: new Date().toISOString(),
    };
    demoPackages.push(pkg);
    res.status(201).json({ data: pkg });
  });
  router.patch('/packages/:id', validate(packageIdParam, 'params'), validate(updatePackageSchema, 'body'), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const pkg = demoPackages.find((p) => p.id === req.params.id);
    if (!pkg) return err(res, 404, 'PACKAGE_NOT_FOUND', 'Package not found.');
    if (pkg.user_id !== user.id) return err(res, 403, 'FORBIDDEN', 'Only the owner can edit this package.');
    for (const k of ['title', 'day_rate', 'shift_hours', 'gear_included', 'deliverables'] as const) {
      if (req.body[k] !== undefined) (pkg as any)[k] = req.body[k];
    }
    res.json({ data: pkg });
  });
  router.delete('/packages/:id', validate(packageIdParam, 'params'), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const idx = demoPackages.findIndex((p) => p.id === req.params.id);
    if (idx < 0) return err(res, 404, 'PACKAGE_NOT_FOUND', 'Package not found.');
    if (demoPackages[idx].user_id !== user.id) return err(res, 403, 'FORBIDDEN', 'Only the owner can delete this package.');
    demoPackages.splice(idx, 1);
    res.json({ data: { deleted: true } });
  });
  router.post('/packages/:id/invite', validate(packageIdParam, 'params'), validate(inviteSchema, 'body'), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const pkg = demoPackages.find((p) => p.id === req.params.id);
    if (!pkg) return err(res, 404, 'PACKAGE_NOT_FOUND', 'Package not found.');
    if (pkg.user_id === user.id) return err(res, 400, 'SELF_INVITE', "You can't invite yourself.");
    let callTitle: string | null = null;
    if (req.body.crew_call_id) {
      const call = ctx.calls().find((c) => c.id === req.body.crew_call_id && c.poster_id === user.id);
      if (!call) return err(res, 404, 'CREW_CALL_NOT_FOUND', 'Crew call not found on your account.');
      callTitle = call.title;
    }
    const sent = inviteCounts.get(user.id) ?? 0;
    if (sent >= INVITES_PER_DAY) return err(res, 429, 'DAILY_LIMIT_REACHED', `You've sent ${INVITES_PER_DAY} package invites today. Try again tomorrow.`);
    if (demoPackageInvites.some((i) => i.package_id === pkg.id && i.from_user_id === user.id && i.crew_call_id === (req.body.crew_call_id ?? null))) {
      return err(res, 409, 'DUPLICATE_INVITE', 'You already sent this invite.');
    }
    inviteCounts.set(user.id, sent + 1);
    const invite: DemoInvite = {
      id: randomUUID(), package_id: pkg.id, from_user_id: user.id, to_user_id: pkg.user_id,
      crew_call_id: req.body.crew_call_id ?? null, message: req.body.message ?? null, status: 'sent', created_at: new Date().toISOString(),
    };
    demoPackageInvites.push(invite);
    ctx.notify(
      pkg.user_id, 'PACKAGE_INVITE', `${user.full_name} invited you: ${TIER_LABEL[pkg.tier_type]}`,
      callTitle ? `For "${callTitle}" at ${pkg.day_rate}/day. Open the invite to reply.` : `Interested in your ${TIER_LABEL[pkg.tier_type]} package at ${pkg.day_rate}/day.`,
      { inviteId: invite.id, packageId: pkg.id, fromUserId: user.id, crew_call_id: invite.crew_call_id },
    );
    res.status(201).json({ data: invite });
  });
}
