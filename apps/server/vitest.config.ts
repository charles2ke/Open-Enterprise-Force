import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests seed a fresh demo company (test/helpers.ts), some inside the test itself. On PostgreSQL that takes a few
    // seconds, close to Vitest's 5-second default.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
