import { defineConfig, devices } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// Pick up NEXT_PUBLIC_API_URL from frontend/.env.local when it is not already in the environment (CI sets it directly).
const envFile = path.join(__dirname, '.env.local');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.E2E_PORT || 3000);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  // The crew-call flow changes shared data, so specs run one after another.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    // Set PW_CHANNEL=msedge to use an installed Edge instead of the downloaded Chromium.
    channel: process.env.PW_CHANNEL || undefined,
  },
  // The whole suite runs once per colour scheme.
  projects: [
    { name: 'chromium-light', use: { ...devices['Desktop Chrome'], colorScheme: 'light' } },
    { name: 'chromium-dark', use: { ...devices['Desktop Chrome'], colorScheme: 'dark' } },
  ],
  webServer: {
    // Needs `npx next build` first, with NEXT_PUBLIC_API_URL set.
    command: `npx next start -p ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
