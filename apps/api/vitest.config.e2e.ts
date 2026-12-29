import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: false,
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    env: {
      SPRINTBOARD_AUTOMATED_TEST: 'true',
      NODE_ENV: 'test',
      PORT: '3000',
    },
  },
});
