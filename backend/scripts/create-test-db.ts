import { Client } from 'pg';
import { loadTestEnv } from '../test/env';

/** Creates the konnect_test database if it is missing. Safe to run repeatedly. */
export async function createTestDb(): Promise<void> {
  loadTestEnv();
  const target = new URL(process.env.DATABASE_URL!);
  const dbName = target.pathname.slice(1);
  if (dbName !== 'konnect_test') {
    throw new Error(`Refusing to create "${dbName}". Test database must be konnect_test.`);
  }

  const admin = new URL(target.toString());
  admin.pathname = '/postgres';
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rows.length === 0) {
      await client.query(`CREATE DATABASE ${dbName}`);
      console.log(`Created database ${dbName}`);
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  createTestDb().catch((err) => {
    console.error('Could not create the test database:', err.message);
    process.exit(1);
  });
}
