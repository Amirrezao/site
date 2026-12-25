import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Wrangler puts pages into the bundle as text, so the tests have to do the same.
  plugins: [{
    name: 'pages-as-text',
    enforce: 'pre',
    load: (id) => id.endsWith('.html') ? `export default ${JSON.stringify(readFileSync(id, 'utf8'))};` : null,
  }],
  test: {
    include: ['engine/test/**/*.test.ts', 'server/test/**/*.test.ts', 'web/test/**/*.test.ts'],
        testTimeout: 60_000,
    hookTimeout: 120_000,
    // The reviews run in a real browser, and a shared machine can be slow for a moment.
    retry: process.env.CI ? 2 : 0,
  },
});
