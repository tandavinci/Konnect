import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { consumeDaily } from '../middleware/redisRateLimit';
import { notificationService } from './notification.service';

export const MAX_PACKAGES = 3;
export const PACKAGE_INVITES_PER_DAY = 20;

const TIER_LABEL: Record<string, string> = {
  crew_only: 'Crew Only',
  crew_core_kit: 'Crew + Core Kit',
  full_turnkey: 'Full Turnkey Unit',
};

interface PackageInput {
  title?: string;
  tier_type?: string;
  day_rate?: number;
  shift_hours?: number;
  gear_included?: string[];
  deliverables?: string;
}

export class PackageService {
  async listForUser(userId: string) {
    const r = await query(
      `SELECT id, user_id, title, tier_type, day_rate, shift_hours, gear_included, deliverables, created_at
       FROM crew_packages WHERE user_id = $1
       ORDER BY CASE tier_type WHEN 'crew_only' THEN 1 WHEN 'crew_core_kit' THEN 2 ELSE 3 END`,
      [userId]
    );
    return r.rows;
  }

  async create(userId: string, input: PackageInput) {
    const count = await query(`SELECT COUNT(*)::int AS n FROM crew_packages WHERE user_id = $1`, [userId]);
    if (count.rows[0].n >= MAX_PACKAGES) {
      throw new AppError(400, `You can publish up to ${MAX_PACKAGES} packages.`, 'PACKAGE_LIMIT');
    }
    try {
      const r = await query(
        `INSERT INTO crew_packages (user_id, title, tier_type, day_rate, shift_hours, gear_included, deliverables)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [userId, input.title, input.tier_type, input.day_rate, input.shift_hours ?? 12, input.gear_included ?? [], input.deliverables ?? null]
      );
      return r.rows[0];
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new AppError(409, `You already have a ${TIER_LABEL[input.tier_type!]} package. Edit it instead.`, 'DUPLICATE_TIER');
      }
      throw err;
    }
  }

  async update(userId: string, id: string, input: PackageInput) {
    const existing = await query(`SELECT user_id FROM crew_packages WHERE id = $1`, [id]);
    if (existing.rows.length === 0) throw new AppError(404, 'Package not found.', 'PACKAGE_NOT_FOUND');
    if (existing.rows[0].user_id !== userId) throw new AppError(403, 'Only the owner can edit this package.', 'FORBIDDEN');
    const r = await query(
      `UPDATE crew_packages SET
         title = COALESCE($2, title),
         day_rate = COALESCE($3, day_rate),
         shift_hours = COALESCE($4, shift_hours),
         gear_included = COALESCE($5, gear_included),
         deliverables = COALESCE($6, deliverables)
       WHERE id = $1 RETURNING *`,
      [id, input.title ?? null, input.day_rate ?? null, input.shift_hours ?? null, input.gear_included ?? null, input.deliverables ?? null]
    );
    return r.rows[0];
  }

  async remove(userId: string, id: string) {
    const existing = await query(`SELECT user_id FROM crew_packages WHERE id = $1`, [id]);
    if (existing.rows.length === 0) throw new AppError(404, 'Package not found.', 'PACKAGE_NOT_FOUND');
    if (existing.rows[0].user_id !== userId) throw new AppError(403, 'Only the owner can delete this package.', 'FORBIDDEN');
    await query(`DELETE FROM crew_packages WHERE id = $1`, [id]);
    return { deleted: true };
  }

  /** Invite a package owner. `toUserId` must own the package. */
  async invite(fromUserId: string, packageId: string, input: { crew_call_id?: string; message?: string }) {
    const pkg = await query(`SELECT id, user_id, title, tier_type, day_rate FROM crew_packages WHERE id = $1`, [packageId]);
    if (pkg.rows.length === 0) throw new AppError(404, 'Package not found.', 'PACKAGE_NOT_FOUND');
    const p = pkg.rows[0];
    if (p.user_id === fromUserId) throw new AppError(400, "You can't invite yourself.", 'SELF_INVITE');

    let callTitle: string | null = null;
    if (input.crew_call_id) {
      const call = await query(`SELECT title FROM crew_calls WHERE id = $1 AND poster_id = $2`, [input.crew_call_id, fromUserId]);
      if (call.rows.length === 0) throw new AppError(404, 'Crew call not found on your account.', 'CREW_CALL_NOT_FOUND');
      callTitle = call.rows[0].title;
    }

    const refund = await consumeDaily('package_invites', fromUserId, PACKAGE_INVITES_PER_DAY, `You've sent ${PACKAGE_INVITES_PER_DAY} package invites today. Try again tomorrow.`);
    let row;
    try {
      const r = await query(
        `INSERT INTO crew_package_invites (package_id, from_user_id, to_user_id, crew_call_id, message)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [packageId, fromUserId, p.user_id, input.crew_call_id ?? null, input.message ?? null]
      );
      row = r.rows[0];
    } catch (err: any) {
      await refund();
      if (err?.code === '23505') throw new AppError(409, 'You already sent this invite.', 'DUPLICATE_INVITE');
      throw err;
    }

    const sender = await query(`SELECT full_name FROM users WHERE id = $1`, [fromUserId]);
    const name = sender.rows[0]?.full_name ?? 'A producer';
    await notificationService.create({
      userId: p.user_id,
      type: 'PACKAGE_INVITE',
      title: `${name} invited you: ${TIER_LABEL[p.tier_type]}`,
      body: callTitle
        ? `For "${callTitle}" at ${p.day_rate}/day. Open the invite to reply.`
        : `Interested in your ${TIER_LABEL[p.tier_type]} package at ${p.day_rate}/day.`,
      data: { inviteId: row.id, packageId, fromUserId, crew_call_id: input.crew_call_id ?? null, type: 'PACKAGE_INVITE' },
    });
    return row;
  }
}

export const packageService = new PackageService();
