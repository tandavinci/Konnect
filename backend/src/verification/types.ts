import type { IncomingHttpHeaders } from 'http';

export type VerificationOutcome = 'verified' | 'rejected' | 'pending' | 'expired' | 'cancelled';

/** The only facts we keep from a vendor result. No images, no document numbers. */
export interface VerificationMeta {
  country?: string;
  doc_type?: string;
  liveness?: boolean;
}

export interface StartSessionInput {
  userId: string;
}

export interface StartSessionResult {
  /** Vendor transaction id. Matches the webhook to our row. */
  providerRef: string;
  /** Hosted flow the client opens. Empty for the stub. */
  url: string;
}

export interface WebhookResult {
  providerRef: string;
  status: VerificationOutcome;
  reasonCode?: string | null;
  meta?: VerificationMeta;
}

export interface IdentityProvider {
  readonly name: string;
  readonly isStub: boolean;
  startSession(input: StartSessionInput): Promise<StartSessionResult>;
  /**
   * Check the signature on the raw request body and turn it into a result.
   * Throws an AppError (401 bad signature, 503 secret missing) instead of returning on failure.
   */
  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): WebhookResult;
}
