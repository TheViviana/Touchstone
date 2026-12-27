import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { corpusSummary, resolveCorpusOptions } from '../../scripts/bench/generate-corpus.mjs';
import { SYNTHETIC_DIM, syntheticVector } from '../../scripts/bench/synthetic-embed.mjs';
import { findLatestResultFile, validatePerfResult } from '../../scripts/perf-check.mjs';
import { checkAssets, missingAssetKinds } from './bundle-size.mjs';
import { compareCoverage } from './coverage-delta.mjs';
import { ALLOWED, LAYERS, checkLayerImports, checkMatrixConsistency, importsOf } from './deps.mjs';
import { checkDocPurity, checkLayerPlaceholders, checkThresholdText } from './docs.mjs';
import { checkCssLines, checkFileSize } from './file-size.mjs';
import { checkLicenses } from './license.mjs';
import { compareCoverage as compareRustCoverage, readCoverageTotals } from './rust-coverage.mjs';
import { compareFileCounts, compareTestCounts, staticTestCount } from './test-count.mjs';
import { checkVersionSources, readCargoPackageVersion } from './versions.mjs';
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

test('Rust 覆盖率按 4 位截断同精度比较：实测与截断基线相等不误报，真下降仍报非零差值', () => {
  // 回归：CL-115 把实测 77.722567% 四舍五入成 77.7226% 当基线，导致门禁必红并报「差 0pp」。
  assert.deepEqual(compareRustCoverage({ lines: 77.72256728778468 }, { lines: 77.7225 }), []);
  // 浮点边界：72.71 * 10000 = 727099.9999999999，直接 floor 会掉成 72.7099。
  assert.deepEqual(compareRustCoverage({ lines: 72.71 }, { lines: 72.71 }), []);
  const [message] = compareRustCoverage({ lines: 77.72254 }, { lines: 77.7226 });
  assert.match(message, /77\.7225%/);
  assert.match(message, /77\.7226%/);
  assert.match(message, /-0\.0001pp/);
  assert.match(message, /实测原值 77\.722540%/);
});

test('601 行文件必须被拒绝', () => {
  assert.deepEqual(checkFileSize([{ path: 'src/a.ts', lines: 601 }]), [
    { path: 'src/a.ts', lines: 601 },
  ]);
});

test('600 行文件通过', () => {
  assert.deepEqual(checkFileSize([{ path: 'src/a.ts', lines: 600 }]), []);
});

test('CSS 与源码共用 600 行上限：601 行失败、600 行通过', () => {
  assert.deepEqual(checkFileSize([{ path: 'src/styles/app.css', lines: 601 }]), [
    { path: 'src/styles/app.css', lines: 601 },
  ]);
  assert.deepEqual(checkFileSize([{ path: 'src/styles/app.css', lines: 600 }]), []);
});

test('CSS 行数棘轮只降不升：超过基线失败、低于基线通过、基线缺失返回 null', () => {
  const baseline = { lines: { 'src/styles/app.css': 6514 } };
  assert.deepEqual(checkCssLines([{ path: 'src/styles/app.css', lines: 6515 }], baseline), [
    { path: 'src/styles/app.css', lines: 6515, baseline: 6514 },
  ]);
  assert.deepEqual(checkCssLines([{ path: 'src/styles/app.css', lines: 6500 }], baseline), []);
  assert.equal(checkCssLines([{ path: 'src/styles/app.css', lines: 6500 }], null), null);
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

test('用例文件数与实际收集数不一致时必须被拒绝', () => {
  assert.deepEqual(compareFileCounts({ collected: 212, reported: 212 }), []);
  assert.deepEqual(compareFileCounts({ collected: 212, reported: 211 }), [
    { rule: 'TEST_FILE_DRIFT collected 212 ≠ reported 211' },
  ]);
});

test('规格缺少代码阈值时必须被拒绝', () => {
  const missing = checkThresholdText('# 空规格', {
    fileSizeMaxLines: 600,
    bundle: {
      jsTotalGzipBytes: 1572864,
      cssTotalGzipBytes: 61440,
      jsChunkGzipBytes: 512000,
    },
    coverage: {
      kernelServicesMinPct: 90,
      overallMinPct: 80,
      branchMinPct: 80,
      maxDropPoints: 0.5,
    },
    cleaning: {
      fidelityMinChars: 0.999,
      fidelityMinCharsPdf: 0.995,
      cleanMinChars: 0.98,
      cleanMinLinks: 0.99,
      cleanMinFootnotes: 0.95,
      structureConfirmMinRatio: 0.5,
    },
    rag: { items: 31, retrievalMin: 0.95, answerMin: 0.8, citationHitMin: 0.85 },
    publishTimeoutSeconds: 180,
  });
  assert.deepEqual(missing, [
    'fileSizeMaxLines',
    'jsTotalGzip',
    'cssTotalGzip',
    'jsChunkGzip',
    'coverageKernelServicesMinPct',
    'coverageOverallMinPct',
    'coverageBranchMinPct',
    'coverageMaxDropPoints',
    'cleaningFidelityMinChars',
    'cleaningFidelityMinCharsPdf',
    'cleaningCleanMinChars',
    'cleaningCleanMinLinks',
    'cleaningCleanMinFootnotes',
    'cleaningStructureConfirmMinRatio',
    'ragRetrievalMin',
    'ragItems',
    'ragAnswerMin',
    'ragCitationHitMin',
    'publishTimeoutSeconds',
  ]);
});

const GATES_CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);
const PROMPT_TEXT = readFileSync(new URL('../../Prompt.md', import.meta.url), 'utf8');

test('性能预算 config.perf 必须与约定四项预算和语料规模一致', () => {
  assert.deepEqual(GATES_CONFIG.perf, {
    coldStartMs: 2000,
    firstPaintMs: 500,
    indexLoad100kMs: 3000,
    retrievalP95_100kMs: 800,
    retrievalRounds: 20,
    corpusChunks: 100000,
    corpusDim: 1024,
    corpusDocs: 500,
  });
});

test('规格缺少任一 perf 阈值 token 时必须报违规', () => {
  assert.deepEqual(checkThresholdText(PROMPT_TEXT, GATES_CONFIG), []);
  const stripped = PROMPT_TEXT.replaceAll('启动 ≤ 2000 ms', '')
    .replaceAll('首屏渲染 ≤ 500 ms', '')
    .replaceAll('索引加载 ≤ 3000 ms', '')
    .replaceAll('检索 p95 ≤ 800 ms', '');
  assert.deepEqual(checkThresholdText(stripped, GATES_CONFIG), [
    'perfColdStartMs',
    'perfFirstPaintMs',
    'perfIndexLoadMs',
    'perfRetrievalP95Ms',
  ]);
});

test('合成语料参数与生成器输出一致且嵌入函数确定性归一', () => {
  const perf = GATES_CONFIG.perf;
  const options = resolveCorpusOptions({
    chunks: perf.corpusChunks,
    dim: perf.corpusDim,
    docs: perf.corpusDocs,
  });
  assert.match(corpusSummary(options), /chunks=100000 dim=1024/);
  assert.equal(options.chunks / options.docs, 200);
  assert.equal(perf.corpusDim, SYNTHETIC_DIM);
  const vector = syntheticVector('备份策略', perf.corpusDim);
  const again = syntheticVector('备份策略', perf.corpusDim);
  assert.deepEqual(Array.from(vector.slice(0, 16)), Array.from(again.slice(0, 16)));
  let norm = 0;
  for (const value of vector) norm += value * value;
  assert.ok(Math.abs(Math.sqrt(norm) - 1) < 1e-3);
  const other = syntheticVector('备份策略 另一条', perf.corpusDim);
  assert.notDeepEqual(Array.from(vector.slice(0, 4)), Array.from(other.slice(0, 4)));
});

test('最新性能实测结果结构合法、数值为正且不含本机绝对路径', () => {
  const latest = findLatestResultFile();
  assert.ok(latest, '缺少 docs/benchmarks/results/*-perf-foundation.json');
  const result = JSON.parse(readFileSync(latest, 'utf8'));
  assert.deepEqual(validatePerfResult(result, GATES_CONFIG.perf), []);
  assert.equal(result.corpus.chunks, 100000);
  assert.equal(result.corpus.dim, 1024);
  assert.equal(result.corpus.docs, 500);
  for (const name of ['launch', 'firstPaint', 'indexLoad']) {
    const metric = result.metrics[name];
    assert.ok(metric.samples.length > 0);
    assert.ok(metric.medianMs > 0);
    assert.equal(metric.verdict, metric.medianMs <= metric.budgetMs ? 'pass' : 'over');
  }
  const retrieval = result.metrics.retrieval;
  assert.ok(retrieval.samples.length > 0);
  assert.ok(retrieval.p95Ms > 0);
  assert.equal(retrieval.verdict, retrieval.p95Ms <= retrieval.budgetMs ? 'pass' : 'over');
  assert.ok(!JSON.stringify(result).includes('/Users/'));
});

test('pnpm check 不接入任何墙钟 perf 步骤', () => {
  const checkText = readFileSync(new URL('../check.mjs', import.meta.url), 'utf8');
  assert.ok(!checkText.includes('perf:'));
});

test('层边界：ui/services 不得引入 node:*，副作用 import 也必须被扫描', () => {
  assert.deepEqual(importsOf("import 'node:fs';\nimport fs from 'node:fs';\n"), [
    'node:fs',
    'node:fs',
  ]);
  assert.deepEqual(
    checkLayerImports([
      { path: 'src/ui/App.tsx', imports: ['node:fs'] },
      { path: 'src/services/ask-service.ts', imports: ['node:path'] },
      { path: 'src/adapters/tauri/fs.ts', imports: ['node:fs'] },
    ]).map((item) => `${item.path}:${item.specifier}:${item.rule}`),
    [
      'src/ui/App.tsx:node:fs:ui!->external',
      'src/services/ask-service.ts:node:path:services!->external',
    ],
  );
});
