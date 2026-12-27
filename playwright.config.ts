import { mkdirSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// 发布证据目录：JSON 报告器写到 reports/e2e-results.json，目录不存在时先创建。
mkdirSync('reports', { recursive: true });

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  reporter: [['list'], ['json', { outputFile: 'reports/e2e-results.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'pnpm build && pnpm preview --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
