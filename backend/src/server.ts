import http from 'http';
import app from './app';
import { config } from './config';
import { initSocketServer } from './services/chat.service';
import { startAggregateJobs } from './jobs/aggregate';

const server = http.createServer(app);

// Initialize WebSocket server
initSocketServer(server);

server.listen(config.port, () => {
  console.log(`Konnect API server running on port ${config.port}`);
  console.log(`Environment: ${config.nodeEnv}`);
  console.log(`Health check: http://localhost:${config.port}/health`);
});

// Rollups and retention run in this process. Off in tests, and in demo mode (no database or Redis).
if (config.nodeEnv !== 'test' && process.env.DEMO_MODE !== 'true') startAggregateJobs();

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => {
    process.exit(0);
  });
});
