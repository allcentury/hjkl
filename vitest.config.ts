// Unit tests (test/). The interaction tests in e2e/ run under Playwright.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Needs a real browser and extension APIs: covered by the interaction tests (e2e/).
      exclude: [
        'src/background.ts',
        'src/content.ts',
        'src/runtime.ts',
        'src/options.ts',
        'src/editable.ts',
        'src/adapters/claude-docs.ts',
        'src/adapters/google-docs.ts',
        'src/dev/**',
      ],
      reporter: ['text-summary', 'text'],
      // A floor, not a target: raise it when coverage goes up, never lower it to merge.
      thresholds: { lines: 95, statements: 93, branches: 85, functions: 90 },
    },
  },
});
