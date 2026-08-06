import { Pool } from 'pg';
import { config } from './index';

export const pool = new Pool({
  connectionString: config.database.url,
  // Don't hold connections indefinitely
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('Unexpected database pool error:', err.message);
  // Don't exit the process - let the app handle individual query failures gracefully
});

export async function query(text: string, params?: any[]) {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    if (config.nodeEnv === 'development') {
      console.log('Executed query', { text: text.substring(0, 80), duration, rows: res.rowCount });
    }
    return res;
  } catch (err: any) {
    const duration = Date.now() - start;
    console.error('Query error', { text: text.substring(0, 80), duration, error: err.message });
    throw err;
  }
}

export async function getClient() {
  const client = await pool.connect();
  return client;
}
