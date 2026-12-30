import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

// 覆盖率阈值单一来源：与 docs/06-TESTING.md、docs/02-MODULES.md 引用的配置对齐，避免写死两份。
const coverageGates = (
  JSON.parse(readFileSync(new URL('./config/quality-gates.json', import.meta.url), 'utf8')) as {
    coverage: { kernelServicesMinPct: number; overallMinPct: number; branchMinPct: number };
  }
).coverage;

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
    rollupOptions: {
      output: {
        // 三语文案目录独立成块：静态加载不变，避免主入口 chunk 被多语言文案顶破单块 gzip 上限。
        manualChunks(id) {
          if (id.includes('/src/kernel/i18n/')) return 'i18n';
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // 纯逻辑测试（kernel、性质测试）不需要 DOM：拆成 node 项目，避免每个文件新建一次 jsdom
    // （212 次 jsdom ≈ 61% tracked time）。其余项目仍是 jsdom，两边 include 互补不重叠。
    include: [],
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/kernel/**/*.test.ts', 'tests/property/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: [
            'src/*.test.{ts,tsx}',
            'src/adapters/**/*.test.{ts,tsx}',
            'src/services/**/*.test.{ts,tsx}',
            'src/ui/**/*.test.{ts,tsx}',
            'tests/config/**/*.test.{ts,tsx}',
            'tests/wiring/**/*.test.{ts,tsx}',
          ],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/test/**',
        'src/main.tsx',
        // 生成物：Tauri Specta 运行时桩不被产品代码执行，前端只 import type（ADR 0068）
        'src/adapters/tauri/ipc-bindings.generated.ts',
      ],
      thresholds: {
        lines: coverageGates.overallMinPct,
        functions: 80,
        statements: 80,
        branches: coverageGates.branchMinPct,
        'src/kernel/**': {
          lines: coverageGates.kernelServicesMinPct,
          branches: coverageGates.branchMinPct,
        },
        'src/services/**': {
          lines: coverageGates.kernelServicesMinPct,
          branches: coverageGates.branchMinPct,
        },
        'src/adapters/**': {
          lines: coverageGates.kernelServicesMinPct,
          branches: coverageGates.branchMinPct,
        },
        'src/ui/**': {
          // UI 行覆盖 90% 门槛已下线，改由桌面/浏览器 E2E 承担用户路径（ADR 0069）；分支下限保留。
          branches: coverageGates.branchMinPct,
        },
        'src/adapters/importers/pdf.ts': {
          lines: 85,
        },
        'src/ui/WorkspaceView.tsx': {
          lines: 85,
        },
      },
    },
  },
});
