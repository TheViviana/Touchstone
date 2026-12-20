import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

const alias = {
  '@kernel': fileURLToPath(new URL('./src/kernel/index.ts', import.meta.url)),
  '@ports': fileURLToPath(new URL('./src/ports/index.ts', import.meta.url)),
  '@adapters': fileURLToPath(new URL('./src/adapters/index.ts', import.meta.url)),
  '@services': fileURLToPath(new URL('./src/services/index.ts', import.meta.url)),
  '@ui': fileURLToPath(new URL('./src/ui/index.ts', import.meta.url)),
  '@theme': fileURLToPath(new URL('./src/theme/index.ts', import.meta.url)),
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/kernel/**', 'src/services/**'],
    },
  },
});
