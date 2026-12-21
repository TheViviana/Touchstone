import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAssets, missingAssetKinds } from './bundle-size.mjs';
import { compareCoverage } from './coverage-delta.mjs';
import { ALLOWED, LAYERS, checkLayerImports, checkMatrixConsistency } from './deps.mjs';
import {
  checkDeliveryArtifacts,
  checkDeliveryBindings,
  checkDeliveryDeclarations,
  checkDocPurity,
  checkLayerPlaceholders,
  checkThresholdText,
  deliveryTokens,
  summarizeDelivery,
} from './docs.mjs';
import { checkFileSize } from './file-size.mjs';
import { checkLicenses } from './license.mjs';
import { compareCoverage as compareRustCoverage, readCoverageTotals } from './rust-coverage.mjs';
import { compareTestCounts, staticTestCount } from './test-count.mjs';
import { checkVersionSources } from './versions.mjs';
import { historyEntry, latestPassed } from './rag-history.mjs';

const MATRIX_DOCS = [
  '| ↓依赖→   | kernel | ports | adapters | services | ui  | theme |',
  '| -------- | ------ | ----- | -------- | -------- | --- | ----- |',
  '| kernel   | —      | ✗     | ✗        | ✗        | ✗   | ✗     |',
  '| ports    | ✓      | —     | ✗        | ✗        | ✗   | ✗     |',
  '| adapters | ✓      | ✓     | —        | ✗        | ✗   | ✗     |',
  '| services | ✓      | ✓     | ✗        | —        | ✗   | ✗     |',
  '| ui       | ✓      | ✗     | ✗        | ✓        | —   | ✓     |',
  '| theme    | ✗      | ✗     | ✗        | ✗        | ✗   | —     |',
].join('\n');

function eslintMatrixFrom(allowed = ALLOWED) {
  return LAYERS.map((layer) => ({
    files: [`src/${layer}/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: LAYERS.filter((other) => other !== layer && !allowed[layer].has(other)).map(
                (other) => `@${other}`,
              ),
            },
          ],
        },
      ],
    },
  }));
}

test('三处依赖矩阵一致时放行', () => {
  assert.deepEqual(
    checkMatrixConsistency({ eslintConfig: eslintMatrixFrom(), docsText: MATRIX_DOCS }),
    [],
  );
});

test('ESLint 放行越层依赖时必须被拒绝', () => {
  const config = eslintMatrixFrom();
  config[4].rules['no-restricted-imports'][1].patterns[0].group = ['@ports'];
  const violations = checkMatrixConsistency({ eslintConfig: config });
  assert.equal(
    violations.some((item) => item.source === 'eslint' && item.layer === 'ui'),
    true,
  );
});

test('文档矩阵与门禁表不一致时必须被拒绝', () => {
  const drifted = MATRIX_DOCS.replace(
    '| services | ✓      | ✓     | ✗        | —        | ✗   | ✗     |',
    '| services | ✓      | ✓     | ✓        | —        | ✗   | ✗     |',
  );
  assert.deepEqual(checkMatrixConsistency({ docsText: drifted }), [
    {
      source: 'docs',
      layer: 'services',
      rule: 'matrix-drift adapters+kernel+ports+services != kernel+ports+services',
    },
  ]);
});

test('文档缺少依赖矩阵时必须被拒绝', () => {
  assert.deepEqual(checkMatrixConsistency({ docsText: '没有矩阵' }), [
    { source: 'docs', layer: '*', rule: 'matrix-missing' },
  ]);
});

test('engines 与 .nvmrc 不一致时必须被拒绝', () => {
  const violations = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=22.18.0 <23',
    workflows: [],
    nodeVersion: '26.14.0',
  });
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['ENGINES_MISMATCH'],
  );
});

test('CI 硬编码 Node 版本或未跟随 .nvmrc 时必须被拒绝', () => {
  const pinned = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [{ path: 'ci.yml', text: 'uses: actions/setup-node@v4\nwith:\n  node-version: 22' }],
    nodeVersion: '26.14.0',
  });
  assert.deepEqual(
    pinned.map((item) => item.rule),
    ['CI_HARDCODED_NODE'],
  );

  const missing = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [{ path: 'ci.yml', text: 'uses: actions/setup-node@v4' }],
    nodeVersion: '26.14.0',
  });
  assert.deepEqual(
    missing.map((item) => item.rule),
    ['CI_NODE_NOT_FROM_NVMRC'],
  );
});

test('本地 Node 低于 .nvmrc 时必须被拒绝', () => {
  const violations = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [
      { path: 'ci.yml', text: 'uses: actions/setup-node@v4\n  node-version-file: .nvmrc' },
    ],
    nodeVersion: '22.12.0',
  });
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['NODE_MAJOR_MISMATCH'],
  );
});

test('tauri.conf 与 package.json 版本不一致必须被拒绝', () => {
  const violations = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [],
    nodeVersion: '26.14.0',
    appVersion: '0.4.0',
    tauriVersion: '9.9.9',
    releaseNotes: ['0.4.0'],
  });
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['TAURI_VERSION_MISMATCH'],
  );
});

test('缺少对应版本的发布说明必须被拒绝', () => {
  const violations = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [],
    nodeVersion: '26.14.0',
    appVersion: '0.4.0',
    tauriVersion: '0.4.0',
    releaseNotes: ['0.3.0'],
  });
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['RELEASE_NOTES_MISSING'],
  );
});

test('未提供应用版本时只校验 Node 来源，不误报', () => {
  const violations = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [],
    nodeVersion: '26.14.0',
  });
  assert.deepEqual(violations, []);
});

test('覆盖率低于基线必须被拒绝', () => {
  const violations = compareCoverage(
    { lines: 92.28, statements: 89.7, functions: 90.07, branches: 77.07 },
    { lines: 99.9, statements: 89.7, functions: 90.07, branches: 77.07 },
  );
  assert.deepEqual(violations, [{ metric: 'lines', previous: 99.9, current: 92.28 }]);
  assert.deepEqual(
    compareCoverage(
      { lines: 92.28, statements: 89.7, functions: 90.07, branches: 77.07 },
      { lines: 92.0, statements: 89.7, functions: 90.07, branches: 77.07 },
    ),
    [],
  );
});

test('行覆盖率任何下降都红，语句/函数/分支保留 0.5pp 容差', () => {
  const baseline = { lines: 92.28, statements: 89.7, functions: 90.07, branches: 77.07 };
  assert.deepEqual(compareCoverage({ ...baseline, lines: 92.27 }, baseline), [
    { metric: 'lines', previous: 92.28, current: 92.27 },
  ]);
  assert.deepEqual(compareCoverage({ ...baseline, branches: 76.8 }, baseline), []);
});

test('RAG 历史行按阈值自动标记 passed / failed', () => {
  const base = {
    at: '2026-12-22T00:00:00Z',
    items: 31,
    scoreable: 23,
    threshold: 0.95,
    misses: [],
  };
  assert.equal(historyEntry({ ...base, retCov: 0.96 }).status, 'passed');
  assert.equal(historyEntry({ ...base, retCov: 0.5, misses: ['F08'] }).status, 'failed');
});

test('release-check 只取最近一次通过，失败行不占据最近一次', () => {
  const rows = [
    historyEntry({ at: 't0', retCov: 0.96, items: 31, scoreable: 23, threshold: 0.95, misses: [] }),
    historyEntry({
      at: 't1',
      retCov: 0.5,
      items: 31,
      scoreable: 23,
      threshold: 0.95,
      misses: ['F08'],
    }),
  ];
  assert.equal(rows.at(-1).status, 'failed');
  assert.equal(latestPassed(rows)?.at, 't0');
});

test('无 status 的旧行按 retCov 判定；全失败时返回 null', () => {
  assert.equal(latestPassed([{ at: 'legacy', retCov: 0.96, threshold: 0.95 }])?.at, 'legacy');
  assert.equal(latestPassed([{ at: 'legacy', retCov: 0.5, threshold: 0.95 }]), null);
  assert.equal(latestPassed([]), null);
});

test('Rust 行覆盖率任何下降都红（与 JS 同规则）', () => {
  assert.equal(compareRustCoverage({ lines: 72.71 }, { lines: 72.7127 }).length, 1);
  assert.equal(compareRustCoverage({ lines: 72.7127 }, { lines: 72.7127 }).length, 0);
});

test('601 行文件必须被拒绝', () => {
  assert.deepEqual(checkFileSize([{ path: 'src/a.ts', lines: 601 }]), [
    { path: 'src/a.ts', lines: 601 },
  ]);
});

test('600 行文件通过', () => {
  assert.deepEqual(checkFileSize([{ path: 'src/a.ts', lines: 600 }]), []);
});

test('ui 直接 import adapters 必须被拒绝', () => {
  assert.deepEqual(checkLayerImports([{ path: 'src/ui/App.tsx', imports: ['@adapters'] }]), [
    { path: 'src/ui/App.tsx', specifier: '@adapters', rule: 'ui!->adapters' },
  ]);
});

test('kernel import react 必须被拒绝', () => {
  const violations = checkLayerImports([{ path: 'src/kernel/note.ts', imports: ['react'] }]);
  assert.equal(violations[0]?.rule, 'kernel!->external');
});

test('文档含生成器元数据必须被拒绝', () => {
  assert.deepEqual(checkDocPurity([{ path: 'A.md', text: '---\nProduceID: x\n---\n' }]), [
    { path: 'A.md', reason: 'generator-metadata' },
  ]);
});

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

test('段内无路径 token 且无声明必须被拒绝', () => {
  const prompt = '### 8.4 M3\n\n发布身份与记录、问答与引用回跳。\n';
  assert.deepEqual(checkDeliveryDeclarations(prompt), [
    { section: '8.4', reason: 'NO_DELIVERABLE_DECLARATION' },
  ]);
});

test('段内显式声明暂无源码交付项后通过', () => {
  const prompt = '### 8.4 M3\n\n发布身份与记录。（本节暂无源码交付项：M3 未开工）\n';
  assert.deepEqual(checkDeliveryDeclarations(prompt), []);
  assert.deepEqual(
    summarizeDelivery(prompt, () => true).map((item) => [item.section, item.tokens, item.declared]),
    [['8.4', 0, true]],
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

test('JS 总体积超限必须被拒绝', () => {
  const result = checkAssets({ js: [{ name: 'a.js', gzip: 2 * 1024 * 1024 }], css: [] });
  assert.equal(result.violations[0]?.kind, 'js-total');
});

test('缺少构建产物时门禁必须失败而不是报 0 B', () => {
  assert.deepEqual(missingAssetKinds({ js: [], css: [] }), ['js', 'css']);
  assert.deepEqual(
    missingAssetKinds({ js: [{ name: 'a.js', gzip: 1 }], css: [{ name: 'a.css', gzip: 1 }] }),
    [],
  );
});

test('空出口层在文档里未标预留必须被拒绝', () => {
  const docs = '| theme | `src/theme/` | 主题状态源单例 | `src/theme/index.ts` |';
  assert.deepEqual(checkLayerPlaceholders(docs, [{ name: 'theme', text: 'export {};\n' }]), [
    { layer: 'theme', reason: 'placeholder-undocumented' },
  ]);
  const documented = '| theme | `src/theme/` | 主题状态预留出口 | `src/theme/index.ts` |';
  assert.deepEqual(checkLayerPlaceholders(documented, [{ name: 'theme', text: 'export {};' }]), []);
  const implemented = '| theme | `src/theme/` | 主题状态源单例 | `src/theme/index.ts` |';
  assert.deepEqual(
    checkLayerPlaceholders(implemented, [{ name: 'theme', text: "export const theme = 'dark';" }]),
    [],
  );
});

test('Rust 覆盖率按 0 容差判定，并解析 totals', () => {
  assert.equal(compareRustCoverage({ lines: 67.05 }, { lines: 67.06 }).length, 1);
  assert.deepEqual(compareRustCoverage({ lines: 67.06 }, { lines: 67.06 }), []);
  assert.deepEqual(readCoverageTotals({ data: [{ totals: { lines: { percent: 71.2 } } }] }), {
    lines: 71.2,
  });
  assert.throws(() => readCoverageTotals({}), /RUST_COV_REPORT_INVALID/);
});

test('不合规许可证必须被拒绝', () => {
  assert.deepEqual(checkLicenses({ 'GPL-3.0': [{ name: 'copyleft-pkg', version: '1.0.0' }] }), [
    { license: 'GPL-3.0', name: 'copyleft-pkg', version: '1.0.0' },
  ]);
});

test('白名单内单许可证与 OR 表达式放行', () => {
  assert.deepEqual(checkLicenses({ MIT: [{ name: 'a', version: '1.0.0' }] }), []);
  assert.deepEqual(checkLicenses({ 'MIT OR GPL-3.0': [{ name: 'b', version: '1.0.0' }] }), []);
  assert.deepEqual(checkLicenses({ 'MIT AND Zlib': [{ name: 'pako', version: '2.1.0' }] }), []);
  assert.deepEqual(checkLicenses({ 'MIT AND GPL-3.0': [{ name: 'c', version: '1.0.0' }] }), [
    { license: 'MIT AND GPL-3.0', name: 'c', version: '1.0.0' },
  ]);
});

test('覆盖率下降超过 0.5 个百分点必须被拒绝', () => {
  assert.deepEqual(
    compareCoverage(
      { lines: 89, statements: 90, functions: 90, branches: 80 },
      {
        lines: 90,
        statements: 90,
        functions: 90,
        branches: 80,
      },
    ),
    [{ metric: 'lines', previous: 90, current: 89 }],
  );
});

test('静态统计只数用例声明，连 it 与限定符一起计入', () => {
  const source = [
    "test('a', () => {});",
    "it('b', () => {});",
    "test.skip('c', () => {});",
    'expect(1).toBe(1);',
  ].join('\n');
  assert.deepEqual(staticTestCount(source), { declarations: 3, expanded: 0 });
  assert.deepEqual(staticTestCount("test.each([[1], [2]])('x', () => {});"), {
    declarations: 1,
    expanded: 1,
  });
});

test('运行时用例少于源码声明时必须被拒绝', () => {
  assert.deepEqual(compareTestCounts({ declarations: 130, runtimeCount: 124, expanded: 0 }), [
    { rule: 'TEST_COUNT_DRIFT runtime 124 < source 130' },
  ]);
});

test('运行时多出的用例必须由 each 展开解释', () => {
  assert.deepEqual(compareTestCounts({ declarations: 124, runtimeCount: 127, expanded: 1 }), []);
  assert.equal(compareTestCounts({ declarations: 124, runtimeCount: 127, expanded: 0 }).length, 1);
  assert.deepEqual(compareTestCounts({ declarations: 127, runtimeCount: 127, expanded: 0 }), []);
});

test('规格缺少代码阈值时必须被拒绝', () => {
  const missing = checkThresholdText('# 空规格', {
    fileSizeMaxLines: 600,
    bundle: {
      jsTotalGzipBytes: 1572864,
      cssTotalGzipBytes: 61440,
      jsChunkGzipBytes: 512000,
    },
    coverage: { kernelServicesMinPct: 90, overallMinPct: 80, maxDropPoints: 0.5 },
    cleaning: {
      fidelityMinChars: 0.999,
      cleanMinChars: 0.98,
      cleanMinLinks: 0.99,
      cleanMinFootnotes: 0.95,
    },
    rag: { items: 31, retrievalMin: 0.95 },
    publishTimeoutSeconds: 180,
  });
  assert.deepEqual(missing, [
    'fileSizeMaxLines',
    'jsTotalGzip',
    'cssTotalGzip',
    'jsChunkGzip',
    'coverageKernelServicesMinPct',
    'coverageOverallMinPct',
    'coverageMaxDropPoints',
    'cleaningFidelityMinChars',
    'cleaningCleanMinChars',
    'cleaningCleanMinLinks',
    'cleaningCleanMinFootnotes',
    'ragRetrievalMin',
    'ragItems',
    'publishTimeoutSeconds',
  ]);
});
