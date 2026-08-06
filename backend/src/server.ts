import http from 'http';
import app from './app';
import { config } from './config';
import { initSocketServer } from './services/chat.service';

const server = http.createServer(app);

// Initialize WebSocket server
initSocketServer(server);

server.listen(config.port, () => {
  console.log(`Konnect API server running on port ${config.port}`);
  console.log(`Environment: ${config.nodeEnv}`);
  console.log(`Health check: http://localhost:${config.port}/health`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => {
    process.exit(0);
  });
});
