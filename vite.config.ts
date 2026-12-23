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
    // 生产包不携带源码映射：dist 里 4.4MB 的 .map 只对本地调试有用。
    sourcemap: false,
  },
  server: {
    port: 1420,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx'],
      thresholds: {
        lines: 80,
        functions: 80,
        statements: 80,
        branches: 60,
        'src/kernel/**': {
          lines: 90,
        },
        'src/services/**': {
          lines: 90,
        },
      },
    },
  },
});
