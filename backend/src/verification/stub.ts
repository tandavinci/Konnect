import type { IncomingHttpHeaders } from 'http';
import { randomUUID } from 'crypto';
import { AppError } from '../middleware/errorHandler';
import { IdentityProvider, StartSessionResult, WebhookResult } from './types';

/**
 * Test-mode provider. It does no ID or face check: a signed-in user finishes the
 * flow by calling POST /verification/stub/complete. It refuses to exist in production.
 */
export class StubIdentityProvider implements IdentityProvider {
  readonly name = 'stub';
  readonly isStub = true;

  constructor() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('The stub identity provider cannot run when NODE_ENV=production. Set IDENTITY_PROVIDER=hyperverge.');
    }
  }

  async startSession(): Promise<StartSessionResult> {
    return { providerRef: `stub-${randomUUID()}`, url: '' };
  }

  verifyWebhook(_rawBody: Buffer, _headers: IncomingHttpHeaders): WebhookResult {
    throw new AppError(404, 'This provider has no webhook.', 'NOT_FOUND');
  }
}
