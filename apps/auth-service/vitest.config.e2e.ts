import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    setupFiles: ['./test/setup-env.ts'],
    // The suites share one real database and some assertions count rows
    // globally, so test files must not run concurrently.
    fileParallelism: false,
  },
});
