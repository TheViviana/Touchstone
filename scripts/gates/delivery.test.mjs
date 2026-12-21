import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkDeliveryAccounting,
  checkDeliveryArtifacts,
  checkDeliveryBindings,
  checkPendingBindings,
  deliveryTokens,
  exportedNames,
  summarizeDelivery,
} from './docs.mjs';

test('交付清单里的文件都存在时放行', () => {
  const prompt = '### 8.1 M0\n\n`vite.config.ts`、`scripts/check.mjs`、`docs/02-MODULES.md`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, () => true),
    [],
  );
  assert.deepEqual(deliveryTokens(prompt), [
    'vite.config.ts',
    'scripts/check.mjs',
    'docs/02-MODULES.md',
  ]);
});

test('交付清单里的文件缺失时必须被拒绝', () => {
  const prompt = '### 8.1 M0\n\n`vite.config.ts`、`scripts/check.mjs`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, (token) => token === 'scripts/check.mjs'),
    ['vite.config.ts'],
  );
});

test('交付清单覆盖 8.1–8.4 段，目录按存在性校验、通配与非路径名称跳过', () => {
  const prompt = [
    '### 8.1 M0',
    '',
    '`src-tauri/`、`scripts/gates/*`、`vite.config.ts`',
    '',
    '### 8.2 M1',
    '',
    '`only-in-8-2.ts`',
    '',
    '### 8.3 M2',
    '',
    '`fidelity` 清洗器、`only-in-8-3.ts`',
    '',
    '### 8.5 M4',
    '',
    '`only-in-8-5.ts`',
  ].join('\n');
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, (token) => ['vite.config.ts', 'src-tauri/'].includes(token)),
    ['only-in-8-2.ts', 'only-in-8-3.ts'],
  );
});

test('8.2 交付项缺文件必须被拒绝', () => {
  const prompt = '### 8.2 M1\n\n`src/services/missing-service.ts`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, () => false),
    ['src/services/missing-service.ts'],
  );
});

test('8.3 交付项缺文件必须被拒绝', () => {
  const prompt = '### 8.3 M2\n\n`src/adapters/missing-adapter.ts`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, () => false),
    ['src/adapters/missing-adapter.ts'],
  );
});

test('8.4 交付项缺文件必须被拒绝', () => {
  const prompt = '### 8.4 M3\n\n`scripts/missing-smoke.mjs`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, () => false),
    ['scripts/missing-smoke.mjs'],
  );
});

test('8.3 交付源码缺同名测试必须被拒绝', () => {
  const prompt = '### 8.3 M2\n\n`src/services/import-service.ts`\n';
  const violations = checkDeliveryBindings(prompt, {
    exists: () => false,
    readText: () => 'export function createImportService() {}\n',
  });
  assert.deepEqual(violations, [
    { token: 'src/services/import-service.ts', reason: 'NO_SIBLING_TEST' },
  ]);
});

test('交付源码没有导出面必须被拒绝', () => {
  const prompt = '### 8.2 M1\n\n`src/kernel/note.ts`\n';
  const violations = checkDeliveryBindings(prompt, {
    exists: () => true,
    readText: () => 'const internal = 1;\n',
  });
  assert.deepEqual(violations, [{ token: 'src/kernel/note.ts', reason: 'NO_EXPORT' }]);
});

test('层级 barrel 只要求导出面，不要求同名测试', () => {
  const prompt = '### 8.1 M0\n\n`src/kernel/index.ts`\n';
  assert.deepEqual(
    checkDeliveryBindings(prompt, {
      exists: () => false,
      readText: () => "export * from './note';\n",
    }),
    [],
  );
});

test('测试文件没有引用任何导出符号必须被拒绝', () => {
  const prompt = '### 8.2 M1\n\n`src/services/workspace-store.ts`\n';
  const violations = checkDeliveryBindings(prompt, {
    exists: () => true,
    readText: (token) =>
      token.endsWith('.test.ts') || token.endsWith('.test.tsx')
        ? "import { somethingElse } from './other';\n"
        : 'export function createWorkspaceStore() {}\n',
  });
  assert.deepEqual(violations, [
    { token: 'src/services/workspace-store.ts', reason: 'NO_EXPORT_IN_TEST' },
  ]);
});

test('Rust 交付项要求内联测试', () => {
  const prompt = '### 8.3 M2\n\n`src-tauri/src/jobs.rs`\n';
  assert.deepEqual(
    checkDeliveryBindings(prompt, { exists: () => true, readText: () => 'pub fn list() {}\n' }),
    [{ token: 'src-tauri/src/jobs.rs', reason: 'NO_INLINE_TESTS' }],
  );
});

test('导出、同名测试与内联测试齐全时交付绑定通过', () => {
  const prompt = [
    '### 8.1 M0',
    '',
    '`src/kernel/note.ts`、`src-tauri/src/jobs.rs`、`scripts/check.mjs`',
  ].join('\n');
  assert.deepEqual(
    checkDeliveryBindings(prompt, {
      exists: (token) => token.endsWith('.test.ts'),
      readText: (token) =>
        token.endsWith('.rs') ? '#[cfg(test)]\nmod tests {}\n' : 'export const note = 1;\n',
    }),
    [],
  );
});

test('集合写法展开成单值逐个校验', () => {
  const prompt = '### 8.1 M0\n\n`src/{kernel,ports,ui}/index.ts`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, (token) => token !== 'src/ports/index.ts'),
    ['src/ports/index.ts'],
  );
  assert.equal(deliveryTokens(prompt).length, 3);
});

test('目录交付项按目录存在性校验', () => {
  const prompt = '### 8.3 M2\n\n`fixtures/import/`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, () => false),
    ['fixtures/import/'],
  );
});

function section84(rows) {
  return [
    '### 8.4 M3',
    '',
    '| #   | 交付项 | 状态 | 绑定路径 |',
    '| --- | ------ | ---- | -------- |',
    ...rows,
  ].join('\n');
}

const PENDING_ROWS = [
  '| 1 | 发布身份与记录 | 待绑 | — |',
  '| 2 | AnythingLLM 写入 | 待绑 | — |',
  '| 3 | 索引重建/重载/校验 | 待绑 | — |',
  '| 4 | 回滚 | 待绑 | — |',
  '| 5 | 问答与引用回跳 | 待绑 | — |',
  '| 6 | 历史文档标注 | 待绑 | — |',
  '| 7 | 隔离烟雾脚本 | 待绑 | — |',
  '| 8 | Playwright 假宿主 E2E | 待绑 | — |',
];

test('段内既无路径也无待绑登记必须被拒绝', () => {
  const prompt = '### 8.4 M3\n\n发布身份与记录、问答与引用回跳。\n';
  assert.deepEqual(checkDeliveryAccounting(prompt), [
    { section: '8.4', reason: 'NO_DELIVERABLE_ACCOUNTING' },
  ]);
});

test('8.4 待绑清单登记 8 项且全部未绑时通过', () => {
  const prompt = section84(PENDING_ROWS);
  assert.deepEqual(checkDeliveryAccounting(prompt), []);
  assert.deepEqual(
    checkPendingBindings(prompt, () => true),
    [],
  );
  assert.deepEqual(
    summarizeDelivery(prompt, () => true).map((item) => [item.section, item.bound, item.pending]),
    [['8.4', 0, 8]],
  );
});

test('删掉一项又不补路径时数字对不上必须被拒绝', () => {
  const prompt = section84(PENDING_ROWS.slice(0, 7));
  assert.deepEqual(
    checkPendingBindings(prompt, () => true),
    [{ section: '8.4', reason: 'DELIVERY_TOTAL_MISMATCH', item: 'accounted=7 expected=8' }],
  );
});

test('标记已绑但路径不存在必须被拒绝', () => {
  const rows = [
    ...PENDING_ROWS.slice(0, 7),
    '| 8 | Playwright 假宿主 E2E | 已绑 | `src/e2e/host.ts` |',
  ];
  assert.deepEqual(
    checkPendingBindings(section84(rows), () => false),
    [{ section: '8.4', reason: 'BOUND_PATH_MISSING', item: 'Playwright 假宿主 E2E' }],
  );
});

test('状态不是已绑/待绑必须被拒绝', () => {
  const rows = [...PENDING_ROWS.slice(0, 7), '| 8 | Playwright 假宿主 E2E | 进行中 | — |'];
  assert.deepEqual(
    checkPendingBindings(section84(rows), () => true),
    [
      { section: '8.4', reason: 'DELIVERY_STATUS_INVALID', item: 'Playwright 假宿主 E2E' },
      { section: '8.4', reason: 'DELIVERY_TOTAL_MISMATCH', item: 'accounted=7 expected=8' },
    ],
  );
});

test('8.4 已绑路径同样走存在性与导出+测试校验', () => {
  const prompt = section84([
    ...PENDING_ROWS.slice(0, 7),
    '| 8 | Playwright 假宿主 E2E | 已绑 | `src/e2e/host.ts` |',
  ]);
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, (token) => token !== 'src/e2e/host.ts'),
    ['src/e2e/host.ts'],
  );
  assert.deepEqual(
    checkDeliveryBindings(prompt, {
      exists: () => false,
      readText: () => 'export const host = 1;\n',
    }),
    [{ token: 'src/e2e/host.ts', reason: 'NO_SIBLING_TEST' }],
  );
  assert.deepEqual(
    checkDeliveryBindings(prompt, {
      exists: (token) => token.endsWith('.test.ts'),
      readText: () => 'export const host = 1;\n',
    }),
    [],
  );
});

test('绑到 scripts/ 的交付项必须被 package.json 脚本调用', () => {
  const rows = [
    ...PENDING_ROWS.slice(0, 6),
    '| 7 | 隔离烟雾脚本 | 已绑 | `scripts/smoke-isolated.mjs` |',
    PENDING_ROWS[7],
  ];
  const prompt = section84(rows);
  assert.deepEqual(
    checkPendingBindings(prompt, () => true, ['node scripts/smoke-isolated.mjs']),
    [],
  );
  assert.deepEqual(
    checkPendingBindings(prompt, () => true, ['node scripts/check.mjs']),
    [{ section: '8.4', reason: 'BOUND_SCRIPT_UNWIRED', item: '隔离烟雾脚本' }],
  );
});

test('汇总行列出已绑路径', () => {
  const rows = [
    ...PENDING_ROWS.slice(0, 6),
    '| 7 | 隔离烟雾脚本 | 已绑 | `scripts/smoke-isolated.mjs` |',
    PENDING_ROWS[7],
  ];
  assert.deepEqual(
    summarizeDelivery(section84(rows), () => true).map((item) => [
      item.bound,
      item.pending,
      item.paths,
    ]),
    [[1, 7, ['scripts/smoke-isolated.mjs']]],
  );
});

function boundRow882(item, index, path, exports) {
  const rows = [...PENDING_ROWS];
  rows[index] = `| ${index + 1} | ${item} | 已绑 | \`${path}\` | ${exports} |`;
  return section84(rows);
}

test('已绑到源码却没声明必备导出必须被拒绝', () => {
  const prompt = boundRow882('回滚', 3, 'src/ui/App.tsx', '—');
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => 'export function App() {}\n',
    ),
    [{ section: '8.4', reason: 'EXPORT_DECLARATION_MISSING', item: '回滚' }],
  );
});

test('已绑源码没有导出登记的符号必须被拒绝', () => {
  const prompt = boundRow882('回滚', 3, 'src/ui/App.tsx', '`rollbackPublish`');
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => 'export function App() {}\n',
    ),
    [{ section: '8.4', reason: 'BOUND_SYMBOL_MISSING', item: '回滚 rollbackPublish' }],
  );
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => 'export function rollbackPublish() {}\n',
    ),
    [],
  );
});

test('脚本类交付允许必备导出写 —', () => {
  const prompt = boundRow882('隔离烟雾脚本', 6, 'scripts/smoke-isolated.mjs', '—');
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      ['node scripts/smoke-isolated.mjs'],
      () => '',
    ),
    [],
  );
});

test('脚本类交付绑到源码目录时不允许写 —', () => {
  const prompt = boundRow882('隔离烟雾脚本', 6, 'src/ui/App.tsx', '—');
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => '',
    ),
    [{ section: '8.4', reason: 'EXPORT_DECLARATION_MISSING', item: '隔离烟雾脚本' }],
  );
});

test('导出名解析覆盖重命名导出、默认导出与 Rust pub 符号', () => {
  assert.deepEqual(exportedNames('export function rollbackPublish() {}\n'), ['rollbackPublish']);
  assert.deepEqual(exportedNames('export { internal as rollbackPublish };\n'), ['rollbackPublish']);
  assert.deepEqual(exportedNames('export default function App() {}\n'), ['App']);
  assert.deepEqual(exportedNames('pub fn finish() {}\n'), ['finish']);
});

test('符号被使用但没导出时仍算缺失', () => {
  const prompt = boundRow882('回滚', 3, 'src/ui/App.tsx', '`rollbackPublish`');
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => 'export const y = rollbackPublish();\n',
    ),
    [{ section: '8.4', reason: 'BOUND_SYMBOL_MISSING', item: '回滚 rollbackPublish' }],
  );
});

test('绑定 Rust 源码时按 pub 符号判定', () => {
  const prompt = boundRow882('回滚', 3, 'src-tauri/src/jobs.rs', '`finish`');
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => 'pub fn finish() {}\n',
    ),
    [],
  );
});

test('绑定的测试文件没有 test/expect 必须被拒绝', () => {
  const prompt = boundRow882('Playwright 假宿主 E2E', 7, 'tests/e2e/host.spec.ts', '—');
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => 'export {};\n',
    ),
    [{ section: '8.4', reason: 'BOUND_TEST_UNASSERTED', item: 'Playwright 假宿主 E2E' }],
  );
  assert.deepEqual(
    checkPendingBindings(
      prompt,
      () => true,
      [],
      () => "test('发布', async () => { expect(1).toBe(1); });\n",
    ),
    [],
  );
});

test('绑定路径没写反引号时按缺失处理', () => {
  const rows = [
    ...PENDING_ROWS.slice(0, 7),
    '| 8 | Playwright 假宿主 E2E | 已绑 | src/e2e/host.ts |',
  ];
  assert.deepEqual(
    checkPendingBindings(section84(rows), () => true),
    [{ section: '8.4', reason: 'BOUND_PATH_MISSING', item: 'Playwright 假宿主 E2E' }],
  );
});

test('分段汇总给出每段的交付项与缺失数', () => {
  const prompt = ['### 8.1 M0', '', '`a.ts`、`b.ts`', '', '### 8.2 M1', '', '`c.ts`'].join('\n');
  assert.deepEqual(
    summarizeDelivery(prompt, (token) => token !== 'b.ts').map((item) => [
      item.section,
      item.tokens,
      item.missing,
    ]),
    [
      ['8.1', 2, 1],
      ['8.2', 1, 0],
    ],
  );
});

test('非路径 token（如能力名）不当作交付物', () => {
  const prompt = '### 8.3 M2\n\n`fidelity`/`clean` 清洗器、`queue`\n';
  assert.deepEqual(
    checkDeliveryArtifacts(prompt, () => false),
    [],
  );
  assert.deepEqual(deliveryTokens(prompt), ['fidelity', 'clean', 'queue']);
});
