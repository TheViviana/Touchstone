import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAssets, missingAssetKinds } from './bundle-size.mjs';
import { compareCoverage } from './coverage-delta.mjs';
import { ALLOWED, LAYERS, checkLayerImports, checkMatrixConsistency } from './deps.mjs';
import { checkDocPurity, checkLayerPlaceholders, checkThresholdText } from './docs.mjs';
import { checkFileSize } from './file-size.mjs';
import { checkLicenses } from './license.mjs';
import { compareCoverage as compareRustCoverage, readCoverageTotals } from './rust-coverage.mjs';
import { checkVersionSources } from './versions.mjs';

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

test('Rust 覆盖率低于基线超过 0.5 个百分点必须失败', () => {
  assert.deepEqual(compareRustCoverage({ lines: 66.56 }, { lines: 67.06 }), []);
  assert.equal(compareRustCoverage({ lines: 66.5 }, { lines: 67.06 }).length, 1);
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

test('规格缺少代码阈值时必须被拒绝', () => {
  const missing = checkThresholdText('# 空规格', {
    fileSizeMaxLines: 600,
    bundle: {
      jsTotalGzipBytes: 1572864,
      cssTotalGzipBytes: 61440,
      jsChunkGzipBytes: 512000,
    },
    coverage: { kernelServicesMinPct: 90, overallMinPct: 80, maxDropPoints: 0.5 },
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
    'ragRetrievalMin',
    'ragItems',
    'publishTimeoutSeconds',
  ]);
});
