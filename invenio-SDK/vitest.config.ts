import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    exclude: ['node_modules', 'dist'],
    testTimeout: 30000,
    setupFiles: ['./tests/setup.ts'],
  },
});
