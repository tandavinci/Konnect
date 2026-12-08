import { AppError } from '../middleware/errorHandler';
import { HyperVergeIdentityProvider } from './hyperverge';
import { StubIdentityProvider } from './stub';
import { IdentityProvider } from './types';

export * from './types';

/**
 * The provider named by IDENTITY_PROVIDER. Outside production it defaults to the stub;
 * in production there is no default, so a missing value refuses requests instead of
 * silently picking one.
 */
export function getIdentityProvider(): IdentityProvider {
  const name = (process.env.IDENTITY_PROVIDER || (process.env.NODE_ENV === 'production' ? '' : 'stub')).toLowerCase();
  if (name === 'stub') {
    try {
      return new StubIdentityProvider();
    } catch {
      throw new AppError(503, 'Identity checks are not set up on this server yet.', 'VERIFICATION_NOT_CONFIGURED');
    }
  }
  if (name === 'hyperverge') return new HyperVergeIdentityProvider();
  throw new AppError(503, 'Identity checks are not set up on this server yet.', 'VERIFICATION_NOT_CONFIGURED');
}
