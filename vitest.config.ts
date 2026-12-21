import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['shared/test/**/*.test.ts', 'server/test/**/*.test.ts', 'client/test/**/*.test.ts', 'service/test/**/*.test.ts'],
    testTimeout: 60000,
  },
});
