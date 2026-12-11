// Vitest config. Tests run against the real SQLite files in db/ (read-only), so no fixtures are needed.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
