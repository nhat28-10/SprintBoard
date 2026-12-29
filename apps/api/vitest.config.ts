import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: false,
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    env: {
      SPRINTBOARD_AUTOMATED_TEST: 'true',
      NODE_ENV: 'test',
      PORT: '3000',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', '**/*.spec.ts', '**/*.d.ts'],
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      thresholds: {
        statements: 75,
        branches: 90,
        functions: 65,
        lines: 75,
      },
    },
  },
});
