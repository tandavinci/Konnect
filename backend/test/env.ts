import dotenv from 'dotenv';
import path from 'path';

/**
 * Point the app at a throwaway database (konnect_test) and Redis db 1 so tests
 * never touch dev data. Connection details come from backend/.env or the
 * environment (CI). Nothing here invents a secret: JWT_SECRET must already exist.
 */
export function loadTestEnv(): void {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });

  for (const name of ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET']) {
    if (!process.env[name]) {
      throw new Error(`Tests need ${name}. Set it in backend/.env or the environment.`);
    }
  }

  const db = new URL(process.env.DATABASE_URL!);
  db.pathname = '/konnect_test';
  process.env.DATABASE_URL = db.toString();

  const redis = new URL(process.env.REDIS_URL!);
  redis.pathname = '/1';
  process.env.REDIS_URL = redis.toString();

  process.env.NODE_ENV = 'test';
  delete process.env.DEMO_MODE;
  process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:3000';
  // Tests make hundreds of requests from one IP; the limiter itself is tested in ratelimit.test.ts.
  process.env.RATE_LIMIT_MAX_REQUESTS = '1000000';
  // Push goes nowhere unless a test points it at its own stub.
  process.env.EXPO_PUSH_URL = 'http://127.0.0.1:9/unreachable';
}

loadTestEnv();
