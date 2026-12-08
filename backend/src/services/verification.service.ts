import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { getIdentityProvider, VerificationMeta, WebhookResult } from '../verification';

/** Shown before the check starts and stored as the consent purpose (DPDP-style purpose limitation). */
export const VERIFICATION_PURPOSE =
  'We check that you are a real person with a government ID and a live face scan, so verified members can follow people and comment. ' +
  'The check is done by our identity partner. Konnect keeps only the result (verified or not), the date, and the country and ID type. ' +
  'We do not keep your ID or face images. You can withdraw and delete this record at any time.';

export interface VerificationStatus {
  status: 'none' | 'pending' | 'verified' | 'rejected' | 'expired' | 'cancelled';
  verified: boolean;
  provider: string | null;
  is_stub: boolean;
  verified_at: string | null;
  reason_code: string | null;
  purpose: string;
}

function providerInfo(): { name: string; isStub: boolean } | null {
  try {
    const p = getIdentityProvider();
    return { name: p.name, isStub: p.isStub };
  } catch {
    return null;
  }
}

export class VerificationService {
  /** Live read used by requireVerified. Never from the JWT. */
  async isVerified(userId: string): Promise<boolean> {
    const r = await query(
      `SELECT 1 FROM identity_verifications WHERE user_id = $1 AND status = 'verified' LIMIT 1`,
      [userId]
    );
    return r.rows.length > 0;
  }

  async getStatus(userId: string): Promise<VerificationStatus> {
    const r = await query(
      `SELECT status, provider, verified_at, reason_code FROM identity_verifications
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    const row = r.rows[0];
    const configured = providerInfo();
    return {
      status: row ? row.status : 'none',
      verified: row?.status === 'verified',
      provider: row?.provider ?? configured?.name ?? null,
      is_stub: (row ? row.provider === 'stub' : configured?.isStub) ?? false,
      verified_at: row?.verified_at ?? null,
      reason_code: row?.reason_code ?? null,
      purpose: VERIFICATION_PURPOSE,
    };
  }

  async start(userId: string): Promise<VerificationStatus & { url: string }> {
    const provider = getIdentityProvider();
    if (await this.isVerified(userId)) {
      throw new AppError(409, 'You are already verified.', 'ALREADY_VERIFIED');
    }
    const session = await provider.startSession({ userId });
    // A new attempt replaces an unfinished one. The partial unique index allows one live row per user.
    await query(`UPDATE identity_verifications SET status = 'cancelled', updated_at = NOW() WHERE user_id = $1 AND status = 'pending'`, [userId]);
    await query(
      `INSERT INTO identity_verifications (user_id, provider, provider_ref, status, consent_at)
       VALUES ($1, $2, $3, 'pending', NOW())`,
      [userId, provider.name, session.providerRef]
    );
    return { ...(await this.getStatus(userId)), url: session.url };
  }

  /** Apply a vendor result. Only a pending row can change, so a late or replayed webhook is ignored. */
  async applyResult(provider: string, result: WebhookResult): Promise<{ updated: boolean }> {
    if (result.status === 'pending') return { updated: false };
    const r = await query(
      `UPDATE identity_verifications SET
         status = $3::varchar,
         verified_at = CASE WHEN $3::varchar = 'verified' THEN NOW() ELSE NULL END,
         reason_code = $4,
         meta = $5::jsonb,
         updated_at = NOW()
       WHERE provider = $1 AND provider_ref = $2 AND status = 'pending'`,
      [provider, result.providerRef, result.status, result.reasonCode ?? null, JSON.stringify(cleanMeta(result.meta))]
    );
    return { updated: (r.rowCount ?? 0) > 0 };
  }

  /** Test mode only: finish the caller's pending session without any ID check. */
  async stubComplete(userId: string, outcome: 'verified' | 'rejected'): Promise<VerificationStatus> {
    const provider = getIdentityProvider();
    if (!provider.isStub) throw new AppError(404, 'Route not found', 'NOT_FOUND');
    const pending = await query(
      `SELECT provider_ref FROM identity_verifications WHERE user_id = $1 AND provider = 'stub' AND status = 'pending'`,
      [userId]
    );
    if (pending.rows.length === 0) throw new AppError(409, 'Start a verification first.', 'NO_PENDING_VERIFICATION');
    await this.applyResult('stub', {
      providerRef: pending.rows[0].provider_ref,
      status: outcome,
      reasonCode: outcome === 'rejected' ? 'stub_rejected' : null,
      meta: { liveness: true },
    });
    return this.getStatus(userId);
  }

  /** Withdraw consent: delete every record for the user. */
  async withdraw(userId: string): Promise<{ deleted: number }> {
    const r = await query(`DELETE FROM identity_verifications WHERE user_id = $1`, [userId]);
    return { deleted: r.rowCount ?? 0 };
  }
}

function cleanMeta(meta: VerificationMeta | undefined): VerificationMeta {
  const out: VerificationMeta = {};
  if (meta?.country) out.country = meta.country;
  if (meta?.doc_type) out.doc_type = meta.doc_type;
  if (typeof meta?.liveness === 'boolean') out.liveness = meta.liveness;
  return out;
}

export const verificationService = new VerificationService();
