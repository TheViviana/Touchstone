import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAssets, missingAssetKinds } from './bundle-size.mjs';
import { compareCoverage } from './coverage-delta.mjs';
import { ALLOWED, LAYERS, checkLayerImports, checkMatrixConsistency } from './deps.mjs';
import { checkDocPurity, checkLayerPlaceholders, checkThresholdText } from './docs.mjs';
import { checkFileSize } from './file-size.mjs';
import { checkLicenses } from './license.mjs';
import { compareCoverage as compareRustCoverage, readCoverageTotals } from './rust-coverage.mjs';
import { compareTestCounts, staticTestCount } from './test-count.mjs';
import { checkVersionSources, readCargoPackageVersion } from './versions.mjs';
import {
  historyEntry,
  latestPassed,
  releaseVerdict,
  waiverComplete,
  waiverStatus,
} from './rag-history.mjs';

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

test('Cargo.toml 与 package.json 版本不一致必须被拒绝', () => {
  const drifted = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [],
    nodeVersion: '26.14.0',
    appVersion: '0.4.0',
    tauriVersion: '0.4.0',
    cargoVersion: '0.3.0',
    releaseNotes: ['0.4.0'],
  });
  assert.deepEqual(
    drifted.map((item) => item.rule),
    ['CARGO_VERSION_MISMATCH'],
  );

  const aligned = checkVersionSources({
    nvmrc: '26.14.0',
    engineRange: '>=26.14.0 <27',
    workflows: [],
    nodeVersion: '26.14.0',
    appVersion: '0.4.0',
    tauriVersion: '0.4.0',
    cargoVersion: '0.4.0',
    releaseNotes: ['0.4.0'],
  });
  assert.deepEqual(aligned, []);
});

test('Cargo.toml 只读取 [package] 段的 version，不误读依赖段', () => {
  const text = [
    '[package]',
    'name = "touchstone"',
    'version = "0.4.0"',
    '',
    '[dependencies.serde]',
    'version = "1"',
    '',
    '[workspace.package]',
    'version = "9.9.9"',
    '',
  ].join('\n');

  assert.equal(readCargoPackageVersion(text), '0.4.0');
  assert.equal(readCargoPackageVersion('[dependencies]\nversion = "1.0.0"\n'), undefined);
  assert.equal(readCargoPackageVersion(''), undefined);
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

test('最新一条失败且无豁免时阻断发布', () => {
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
  const verdict = releaseVerdict(rows);
  assert.equal(verdict.waived.length, 0);
  assert.equal(verdict.problems.length, 1);
  assert.match(verdict.problems[0], /未达标/);
});

const NOW = new Date('2026-12-22T12:00:00+08:00');

function failedRow(extra = {}) {
  return {
    ...historyEntry({
      at: 't1',
      retCov: 0.5,
      items: 31,
      scoreable: 23,
      threshold: 0.95,
      misses: [],
    }),
    ...extra,
  };
}

test('最新一条失败但豁免五字段齐全且未过期时放行并高亮', () => {
  const rows = [
    historyEntry({ at: 't0', retCov: 0.96, items: 31, scoreable: 23, threshold: 0.95, misses: [] }),
    failedRow({
      waived: true,
      waivedReason: '8010 未启动',
      waivedAt: '2026-12-22T10:00:00+08:00',
      waivedUntil: '2026-12-29T10:00:00+08:00',
      waivedBy: 'zero',
    }),
  ];
  const verdict = releaseVerdict(rows, { now: NOW });
  assert.equal(verdict.problems.length, 0);
  assert.equal(verdict.waived.length, 1);
  assert.equal(
    waiverComplete({
      waived: true,
      waivedReason: 'x',
      waivedAt: 'y',
      waivedUntil: '2026-12-29T10:00:00+08:00',
      waivedBy: 'zero',
    }),
    true,
  );
  assert.equal(
    waiverComplete({
      waived: true,
      waivedReason: 'x',
      waivedAt: 'y',
      waivedUntil: '2026-12-29T10:00:00+08:00',
    }),
    false,
  );
});

test('豁免过期后自动阻断', () => {
  const rows = [
    historyEntry({ at: 't0', retCov: 0.96, items: 31, scoreable: 23, threshold: 0.95, misses: [] }),
    failedRow({
      waived: true,
      waivedReason: '8010 未启动',
      waivedAt: '2026-12-20T10:00:00+08:00',
      waivedUntil: '2026-12-21T10:00:00+08:00',
      waivedBy: 'zero',
    }),
  ];
  assert.equal(waiverStatus(rows[1], NOW), 'expired');
  const verdict = releaseVerdict(rows, { now: NOW });
  assert.equal(verdict.waived.length, 0);
  assert.equal(verdict.problems.length, 1);
  assert.match(verdict.problems[0], /已于 2026-12-21T10:00:00\+08:00 过期/);
});

test('waivedUntil 无法解析时阻断', () => {
  const rows = [
    failedRow({
      waived: true,
      waivedReason: 'x',
      waivedAt: 'y',
      waivedUntil: 'not-a-date',
      waivedBy: 'zero',
    }),
  ];
  assert.equal(waiverStatus(rows[0], NOW), 'invalid-date');
  assert.match(releaseVerdict(rows, { now: NOW }).problems[0], /无法解析/);
});

test('豁免缺字段仍视为未豁免并阻断', () => {
  const rows = [
    {
      ...historyEntry({
        at: 't1',
        retCov: 0.5,
        items: 31,
        scoreable: 23,
        threshold: 0.95,
        misses: [],
      }),
      waived: true,
    },
  ];
  assert.equal(releaseVerdict(rows).problems.length, 1);
});

test('Rust 覆盖率报错必须自证差异（4 位精度 + 差值）', () => {
  const [message] = compareRustCoverage({ lines: 72.712 }, { lines: 72.7126 });
  assert.match(message, /72\.7120%/);
  assert.match(message, /72\.7126%/);
  assert.match(message, /-0\.0006pp/);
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
      fidelityMinCharsPdf: 0.995,
      cleanMinChars: 0.98,
      cleanMinLinks: 0.99,
      cleanMinFootnotes: 0.95,
      structureConfirmMinRatio: 0.5,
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
    'cleaningFidelityMinCharsPdf',
    'cleaningCleanMinChars',
    'cleaningCleanMinLinks',
    'cleaningCleanMinFootnotes',
    'cleaningStructureConfirmMinRatio',
    'ragRetrievalMin',
    'ragItems',
    'publishTimeoutSeconds',
  ]);
});
