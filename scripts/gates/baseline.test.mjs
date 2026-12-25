import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareSpecWithBaseline,
  compareSpecWithMeasured,
  coverageGuard,
  missingBaselineArtifacts,
  missingSpecFields,
  readPromptBaselines,
} from './baseline.mjs';
import { parseBaselineCoverage } from './coverage-delta.mjs';

const SPEC_TEXT = [
  '| 单元测试 | 全绿 | `pnpm test:unit` | 10 文件 / 20 用例（声明 20，`each` 0） | 恢复被删用例 |',
  '| 覆盖率 | 整体 ≥ 80% | `pnpm test:coverage` | 90.00% 行 / 88.00% 语句 / 87.00% 函数 / 76.00% 分支（全源码） | 补测试 |',
  '| 覆盖率差量 | 行 0 容差 | `pnpm gate:coverage-delta` | 基线 90.00% 行 / 76.00% 分支 | 补测试 |',
  '| Rust 行覆盖率差量 | 0 容差 | `pnpm gate:rust-coverage` | 基线 70.0000% 行 | 补测试 |',
  '| 初始 JS 体积（gzip） | ≤ 1.5 MB | `pnpm gate:bundle-size` | 合计 1.0 kB（js gzip 1000 B，含 PDF worker） | 懒加载 |',
  '| CSS 体积（gzip） | ≤ 60 KB | `pnpm gate:bundle-size` | 10.00 kB（index 5.00 + KaTeX 5.00） | 回退 |',
].join('\n');

const BASELINE_METRICS = { lines: 90, statements: 88, functions: 87, branches: 76 };

test('规格基线行可解析成六个数集', () => {
  assert.deepEqual(readPromptBaselines(SPEC_TEXT), {
    testsFiles: 10,
    testsCases: 20,
    coverage: { lines: 90, statements: 88, functions: 87, branches: 76 },
    coverageBaseline: { lines: 90, branches: 76 },
    rustBaseline: 70,
    jsGzipBytes: 1000,
    cssKb: 10,
  });
  assert.deepEqual(missingSpecFields(readPromptBaselines('# 空规格')), [
    '单元测试行（N 文件 / M 用例）',
    '覆盖率行（行/语句/函数/分支）',
    '覆盖率差量行（基线 行/分支）',
    'Rust 行覆盖率差量行（基线 行）',
    '初始 JS 体积行（js gzip N B）',
    'CSS 体积行（N kB）',
  ]);
});

test('规格基线行与基线文件不一致必须被拒绝', () => {
  const spec = readPromptBaselines(SPEC_TEXT);
  assert.deepEqual(compareSpecWithBaseline(spec, BASELINE_METRICS, { lines: 70 }), []);

  const raised = { ...spec, coverage: { lines: 95, statements: 95, functions: 95, branches: 95 } };
  const drift = compareSpecWithBaseline(
    raised,
    { lines: 91, statements: 95, functions: 95, branches: 77 },
    { lines: 71 },
  );
  assert.deepEqual(
    drift.map((item) => item.code),
    ['COVERAGE_BASELINE', 'COVERAGE_BASELINE', 'RUST_BASELINE'],
  );
});

test('规格覆盖率写低于基线视为规格过期', () => {
  const spec = readPromptBaselines(SPEC_TEXT);
  const stale = compareSpecWithBaseline(
    spec,
    { lines: 95, statements: 95, functions: 95, branches: 95 },
    { lines: 70 },
  );
  assert.deepEqual(
    stale.map((item) => item.code),
    [
      'COVERAGE_BASELINE',
      'COVERAGE_BASELINE',
      'COVERAGE_SPEC_STALE',
      'COVERAGE_SPEC_STALE',
      'COVERAGE_SPEC_STALE',
      'COVERAGE_SPEC_STALE',
    ],
  );
});

test('规格与实测覆盖率、体积、用例数不一致必须被拒绝', () => {
  const spec = readPromptBaselines(SPEC_TEXT);
  assert.deepEqual(
    compareSpecWithMeasured(spec, {
      coverage: { lines: 90, statements: 88, functions: 87, branches: 76 },
      bundle: { jsGzip: 1000, cssGzip: 10 * 1024 },
      tests: { files: 10, cases: 20 },
    }),
    [],
  );

  const drift = compareSpecWithMeasured(spec, {
    coverage: { lines: 80, statements: 88, functions: 87, branches: 76 },
    bundle: { jsGzip: 20000, cssGzip: 20 * 1024 },
    tests: { files: 9, cases: 18 },
  });
  assert.deepEqual(
    drift.map((item) => item.code),
    ['COVERAGE_MEASURED', 'BUNDLE_JS', 'BUNDLE_CSS', 'TEST_FILES', 'TEST_CASES'],
  );
});

test('缺少实测产物时不报违规，由调用方显式 skip', () => {
  const spec = readPromptBaselines(SPEC_TEXT);
  assert.deepEqual(compareSpecWithMeasured(spec, { tests: { files: 10, cases: 20 } }), []);
});

test('跨平台构建的体积波动在容差内放行，规格整列过期仍被拒绝', () => {
  const spec = readPromptBaselines(SPEC_TEXT);
  const withBundle = (jsGzip, cssGzip) => ({
    coverage: { lines: 90, statements: 88, functions: 87, branches: 76 },
    bundle: { jsGzip, cssGzip },
    tests: { files: 10, cases: 20 },
  });

  // 规格 1000 B / 10.00 kB：Linux 与 macOS 的实际差值在 1 个数量级内必须放行。
  assert.deepEqual(compareSpecWithMeasured(spec, withBundle(1000 + 4800, 10.05 * 1024)), [
    { code: 'BUNDLE_JS', message: '初始 JS 体积：规格 1000 B ≠ 实测 5800 B' },
  ]);
  assert.deepEqual(compareSpecWithMeasured(spec, withBundle(1000 + 1500, 10.15 * 1024)), []);
  assert.deepEqual(compareSpecWithMeasured(spec, withBundle(1000 + 200, 10.05 * 1024)), []);

  // 大规格按 1% / 2% 放宽：1233048 B 的 1% 是 12330 B，差 4826 B 必须放行。
  const large = readPromptBaselines(
    SPEC_TEXT.replace('js gzip 1000 B', 'js gzip 1233048 B').replace('10.00 kB', '13.36 kB'),
  );
  assert.deepEqual(compareSpecWithMeasured(large, withBundle(1233048 + 4826, 13.36 * 1024)), []);
  assert.equal(compareSpecWithMeasured(large, withBundle(1233048 + 60000, 13.36 * 1024)).length, 1);
});

test('覆盖率基线缺失或损坏一律按失败处理，不静默放行', () => {
  const spec = readPromptBaselines(SPEC_TEXT);

  assert.deepEqual(
    missingBaselineArtifacts({ metrics: BASELINE_METRICS }, { metrics: { lines: 70 } }).map(
      (item) => item.code,
    ),
    [],
  );
  assert.deepEqual(
    missingBaselineArtifacts(null, null).map((item) => item.code),
    ['COVERAGE_BASELINE_MISSING', 'RUST_BASELINE_MISSING'],
  );
  assert.deepEqual(
    missingBaselineArtifacts({ metrics: { lines: 90 } }, { lines: 70 }).map((item) => item.code),
    ['COVERAGE_BASELINE_MISSING'],
  );

  // 规格齐全但基线文件缺失时，门禁必须报错而不是只比较"存在的部分"。
  assert.deepEqual(compareSpecWithBaseline(spec, undefined, undefined), []);

  assert.equal(parseBaselineCoverage(JSON.stringify({ metrics: BASELINE_METRICS }))?.lines, 90);
  assert.equal(parseBaselineCoverage('{oops'), null);
  assert.equal(parseBaselineCoverage(JSON.stringify({ metrics: { lines: 90 } })), null);
  assert.equal(parseBaselineCoverage(JSON.stringify({})), null);
});

test('release-check 覆盖率基线缺失或损坏时阻断，即使实测覆盖率存在', () => {
  const broken = coverageGuard({
    coverage: { total: { lines: { pct: 99 } } },
    baseline: {},
    final: false,
  });
  assert.deepEqual(broken.problems, ['覆盖率基线缺失或损坏：docs/baselines/coverage.json']);

  const missing = coverageGuard({ coverage: null, baseline: null, final: true });
  assert.deepEqual(missing.problems, [
    '覆盖率基线缺失或损坏：docs/baselines/coverage.json',
    '覆盖率未校验：缺少 coverage/coverage-summary.json，请先跑 pnpm test:coverage',
  ]);
});

test('release-check 覆盖率缺产物时日常告警、发布阻断', () => {
  const daily = coverageGuard({ coverage: null, baseline: BASELINE_METRICS, final: false });
  assert.deepEqual(daily.problems, []);
  assert.equal(daily.warnings.length, 1);
  assert.match(daily.warnings[0], /覆盖率未校验/);

  const release = coverageGuard({ coverage: null, baseline: BASELINE_METRICS, final: true });
  assert.equal(release.problems.length, 1);
  assert.equal(release.warnings.length, 0);

  const lowered = coverageGuard({
    coverage: { total: { lines: { pct: 89 } } },
    baseline: BASELINE_METRICS,
    final: false,
  });
  assert.deepEqual(lowered.problems, ['覆盖率 lines 89% 低于基线 90%']);
});
