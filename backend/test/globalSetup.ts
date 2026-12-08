import { spawnSync } from 'child_process';
import path from 'path';
import { loadTestEnv } from './env';
import { createTestDb } from '../scripts/create-test-db';
import { makeTestClips } from './clips';

/** Create konnect_test if needed and bring it to the latest migration, once per run. */
export default async function setup(): Promise<void> {
  loadTestEnv();
  await createTestDb();
  makeTestClips();

  const backendDir = path.resolve(__dirname, '..');
  const result = spawnSync(
    process.execPath,
    [require.resolve('ts-node/dist/bin.js'), 'src/database/migrate.ts'],
    { cwd: backendDir, env: process.env, encoding: 'utf-8' }
  );
  if (result.status !== 0) {
    throw new Error(`Migrations failed on konnect_test:\n${result.stdout}\n${result.stderr}`);
  }
}
