import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import routes from './routes';
import demoRoutes from './demo/routes';
import { errorHandler, globalRateLimiter, demoRateLimiter } from './middleware';
import { config } from './config';
import { pool } from './config/database';
import { isRedisConnected } from './config/redis';

const app = express();
const isDemoMode = process.env.DEMO_MODE === 'true';
if (isDemoMode && config.nodeEnv === 'production') {
  throw new Error('DEMO_MODE cannot be enabled when NODE_ENV=production.');
}

if (config.trustProxy) {
  // TRUST_PROXY accepts a hop count (e.g. 1) or a proxy address list
  const hops = Number(config.trustProxy);
  app.set('trust proxy', Number.isInteger(hops) ? hops : config.trustProxy);
}

if (isDemoMode) {
  console.log('*** DEMO MODE ENABLED - Using in-memory mock data ***');
}

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(cors({
  origin: config.corsOrigins,
  credentials: true,
}));

// Vendor webhooks need the exact bytes for the signature check, so this comes before express.json.
app.use('/api/v1/verification/webhook', express.raw({ type: '*/*', limit: '1mb' }));
// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));



// Health check
app.get('/health', async (_req, res) => {
  let db = 'down';
  try {
    await pool.query('SELECT 1');
    db = 'up';
  } catch {
    db = 'down';
  }
  const redisState = isRedisConnected() ? 'up' : 'down';
  const ok = db === 'up' && redisState === 'up';
  res.status(ok || isDemoMode ? 200 : 503).json({
    status: ok ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    demo_mode: isDemoMode,
    db,
    redis: redisState,
  });
});

// API routes - demo mode uses in-memory data, production uses real DB
if (isDemoMode) {
  app.use('/api/v1', demoRateLimiter, demoRoutes);
} else {
  app.use('/api/v1', globalRateLimiter, routes);
}

// 404 handler
app.use((_req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  });
});

// Error handler
app.use(errorHandler);

export default app;
