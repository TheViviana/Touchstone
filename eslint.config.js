import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import { builtinModules } from 'node:module';

const deny = (patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
});

// 零 IO 层不得直接导入 Node 内置模块：与 scripts/gates/deps.mjs 的 IO_FREE_LAYERS 对齐，
// gate:deps 是权威拦截（含 fs/promises 子路径），这里给 lint 期即时反馈。bareNodeBuiltins
// 不是层名，不会被 matrixFromEslintConfig 误判为层矩阵漂移。
const bareNodeBuiltins = builtinModules.filter((name) => !name.startsWith('node:'));
const denyNodeBuiltins = (layer) => ({
  group: bareNodeBuiltins,
  message: `${layer} 不得直接导入 Node 内置模块，请走层契约（gate:deps 同步拦截）。`,
});

// 界面偏好必须经 ui/settings/prefs.ts 读写（ADR 0049）：统一「读不到用默认、写不进只影响本次会话」的降级语义。
const NO_DIRECT_STORAGE_MESSAGE =
  '界面层不得直连 localStorage/sessionStorage：读写偏好请走 src/ui/settings/prefs.ts（ADR 0049）。';
const noDirectStorage = {
  'no-restricted-syntax': [
    'error',
    { selector: 'Identifier[name="localStorage"]', message: NO_DIRECT_STORAGE_MESSAGE },
    { selector: 'Identifier[name="sessionStorage"]', message: NO_DIRECT_STORAGE_MESSAGE },
  ],
};

const layerRules = [
  {
    files: ['src/kernel/**/*.{ts,tsx}'],
    rules: deny([
      {
        group: ['@ports', '@adapters', '@services', '@ui', '@theme'],
        message: 'kernel 只能依赖自身。',
      },
      { group: ['react', 'react-dom', '@tauri-apps/*', 'node:*'], message: 'kernel 必须零依赖。' },
      denyNodeBuiltins('kernel'),
    ]),
  },
  {
    files: ['src/ports/**/*.{ts,tsx}'],
    rules: deny([
      { group: ['@adapters', '@services', '@ui', '@theme'], message: 'ports 只能依赖 kernel。' },
      { group: ['react', 'react-dom', '@tauri-apps/*', 'node:*'], message: 'ports 只有类型。' },
      denyNodeBuiltins('ports'),
    ]),
  },
  {
    files: ['src/adapters/**/*.{ts,tsx}'],
    rules: deny([
      { group: ['@services', '@ui', '@theme'], message: 'adapters 不得依赖 services/ui/theme。' },
    ]),
  },
  {
    files: ['src/services/**/*.{ts,tsx}'],
    rules: deny([
      { group: ['@adapters', '@ui', '@theme'], message: 'services 只认 kernel + ports。' },
      {
        group: ['react', 'react-dom', '@tauri-apps/*', 'node:*'],
        message: 'services 不得直接接触 UI、宿主或 Node 内置模块。',
      },
      denyNodeBuiltins('services'),
    ]),
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      ...deny([
        {
          group: ['@adapters', '@ports', '@tauri-apps/*', 'node:*'],
          message: 'ui 只认 services 暴露的契约，不得读文件或碰宿主。',
        },
        denyNodeBuiltins('ui'),
      ]),
      ...noDirectStorage,
    },
  },
  {
    files: ['src/theme/**/*.{ts,tsx}'],
    rules: deny([
      { group: ['@kernel', '@ports', '@adapters', '@services', '@ui'], message: 'theme 独立。' },
    ]),
  },
];

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      'src-tauri/target/**',
      // 生成物：Tauri Specta 原始输出（含运行时辅助与 as any 等生成代码，ADR 0068）
      'src/adapters/tauri/ipc-bindings.generated.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // type-aware 规则需要 TypeScript 项目信息；e2e 不在 tsconfig include 内，单独保持非 type-aware。
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}', 'vite.config.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  ...layerRules,
  {
    files: ['src/main.tsx', '**/*.test.{ts,tsx}', 'src/test/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': 'off', 'no-restricted-syntax': 'off' },
  },
  {
    // 偏好层是界面唯一的 localStorage 入口，其余界面文件一律走 prefs 助手（ADR 0049）。
    files: ['src/ui/settings/prefs.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  prettier,
);
