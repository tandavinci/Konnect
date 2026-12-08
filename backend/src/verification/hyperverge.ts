import type { IncomingHttpHeaders } from 'http';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { AppError } from '../middleware/errorHandler';
import { IdentityProvider, StartSessionInput, StartSessionResult, VerificationMeta, VerificationOutcome, WebhookResult } from './types';

/**
 * HyperVerge hosted-workflow adapter (face liveness + India ID types).
 *
 * NOT VERIFIED against a live HyperVerge sandbox. Their documentation sits behind a login
 * and no credentials were available, so the three assumptions below are marked and each is
 * overridable by env without a code change:
 *   1. The hosted workflow link accepts our transaction id as the `transactionId` query parameter.
 *   2. The webhook carries an HMAC-SHA256 (hex) of the raw body in the header named by
 *      HYPERVERGE_SIGNATURE_HEADER (default x-hyperverge-signature).
 *   3. The JSON body has transactionId, a status string, and optional reason / country / docType / liveness fields.
 * Anything that does not parse is treated as "pending", never as verified.
 */
export class HyperVergeIdentityProvider implements IdentityProvider {
  readonly name = 'hyperverge';
  readonly isStub = false;

  private linkBase(): string {
    const link = process.env.HYPERVERGE_WORKFLOW_LINK;
    if (!link) throw new AppError(503, 'Identity checks are not set up on this server yet.', 'VERIFICATION_NOT_CONFIGURED');
    return link;
  }

  async startSession(_input: StartSessionInput): Promise<StartSessionResult> {
    const providerRef = `hv-${randomUUID()}`;
    const url = new URL(this.linkBase());
    if (url.protocol !== 'https:') throw new AppError(503, 'Identity checks are not set up on this server yet.', 'VERIFICATION_NOT_CONFIGURED');
    url.searchParams.set('transactionId', providerRef);
    return { providerRef, url: url.toString() };
  }

  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): WebhookResult {
    const secret = process.env.HYPERVERGE_WEBHOOK_SECRET;
    // Fail closed: with no secret every webhook is refused.
    if (!secret) throw new AppError(503, 'Identity webhooks are not set up on this server.', 'VERIFICATION_NOT_CONFIGURED');
    const headerName = (process.env.HYPERVERGE_SIGNATURE_HEADER || 'x-hyperverge-signature').toLowerCase();
    const sent = headers[headerName];
    const sentValue = Array.isArray(sent) ? sent[0] : sent;
    if (!sentValue || !Buffer.isBuffer(rawBody)) throw new AppError(401, 'Bad webhook signature.', 'INVALID_SIGNATURE');
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const given = sentValue.replace(/^sha256=/i, '').trim().toLowerCase();
    const a = Buffer.from(expected);
    const b = Buffer.from(given);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new AppError(401, 'Bad webhook signature.', 'INVALID_SIGNATURE');

    let body: any;
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new AppError(400, 'Webhook body is not JSON.', 'VALIDATION_ERROR');
    }
    const providerRef = typeof body?.transactionId === 'string' ? body.transactionId : '';
    if (!providerRef) throw new AppError(400, 'Webhook has no transaction id.', 'VALIDATION_ERROR');

    const meta: VerificationMeta = {};
    if (typeof body.country === 'string') meta.country = body.country.slice(0, 3).toUpperCase();
    if (typeof body.docType === 'string') meta.doc_type = body.docType.slice(0, 40);
    if (typeof body.liveness === 'boolean') meta.liveness = body.liveness;
    return {
      providerRef,
      status: mapStatus(body.status),
      reasonCode: typeof body.reason === 'string' ? body.reason.slice(0, 60) : null,
      meta,
    };
  }
}

function mapStatus(value: unknown): VerificationOutcome {
  const s = typeof value === 'string' ? value.toLowerCase() : '';
  if (['auto_approved', 'approved', 'verified', 'success'].includes(s)) return 'verified';
  if (['auto_declined', 'declined', 'rejected', 'failed'].includes(s)) return 'rejected';
  if (['expired'].includes(s)) return 'expired';
  if (['cancelled', 'canceled', 'user_cancelled'].includes(s)) return 'cancelled';
  return 'pending';
}
