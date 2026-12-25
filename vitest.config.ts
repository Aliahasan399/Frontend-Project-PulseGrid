import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    globals: false,
    setupFiles: ['./tests/setup.ts'],
    pool: 'threads',
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/integration/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/domain/**', 'src/services/**', 'src/utils/**', 'src/workers/**'],
      exclude: ['src/**/*.d.ts', 'src/workers/stream.worker.ts', 'src/workers/benchmark.worker.ts'],
    },
  },
});
