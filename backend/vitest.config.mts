import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/globalSetup.ts'],
    setupFiles: ['test/env.ts'],
    // Every file shares one database, so files run one after another.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
