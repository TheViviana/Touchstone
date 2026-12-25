import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { measureAssets } from './bundle-size.mjs';
import { staticTestCount } from './test-count.mjs';

const SPEC_FIELD = {
  tests: '单元测试行（N 文件 / M 用例）',
  coverage: '覆盖率行（行/语句/函数/分支）',
  coverageBaseline: '覆盖率差量行（基线 行/分支）',
  rustBaseline: 'Rust 行覆盖率差量行（基线 行）',
  jsGzipBytes: '初始 JS 体积行（js gzip N B）',
  cssKb: 'CSS 体积行（N kB）',
};

const COVERAGE_TOLERANCE = 0.02;
const BUNDLE_JS_MIN_TOLERANCE = 2048;
const BUNDLE_CSS_MIN_TOLERANCE = 0.06;

/** 同一份源码在 macOS 与 Linux 上构建的体积会差几 KB（依赖可选平台分支与压缩实现），
 *  容差按规格值的 1%（CSS 2%）吸收平台差异，同时仍能拦住"规格整列过期"这类几十 KB 起的漂移。 */
function bundleTolerance(spec, minimum, percent) {
  return Number(Math.max(minimum, spec * percent).toFixed(2));
}

function row(text, label) {
  const line = new RegExp(`^\\|\\s*${label}\\s*\\|.*$`, 'm').exec(text)?.[0] ?? '';
  return line;
}

function number(value) {
  return value === undefined ? null : Number(value);
}

export function readPromptBaselines(text) {
  const testsRow = row(text, '单元测试');
  const coverageRow = row(text, '覆盖率');
  const baselineRow = row(text, '覆盖率差量');
  const rustRow = row(text, 'Rust 行覆盖率差量');
  const jsRow = row(text, '初始 JS 体积（gzip）');
  const cssRow = row(text, 'CSS 体积（gzip）');

  const tests = /(\d+) 文件 \/ (\d+) 用例/.exec(testsRow);
  const coverage =
    /(\d+\.\d+)% 行 \/ (\d+\.\d+)% 语句 \/ (\d+\.\d+)% 函数 \/ (\d+\.\d+)% 分支/.exec(coverageRow);
  const baseline = /基线 (\d+(?:\.\d+)?)% 行 \/ (\d+(?:\.\d+)?)% 分支/.exec(baselineRow);
  const rust = /基线 (\d+(?:\.\d+)?)% 行/.exec(rustRow);
  const jsGzip = /js gzip (\d+) B/.exec(jsRow);
  const css = /(\d+\.\d+) kB/.exec(cssRow);

  return {
    testsFiles: number(tests?.[1]),
    testsCases: number(tests?.[2]),
    coverage: coverage
      ? {
          lines: number(coverage[1]),
          statements: number(coverage[2]),
          functions: number(coverage[3]),
          branches: number(coverage[4]),
        }
      : null,
    coverageBaseline: baseline
      ? { lines: number(baseline[1]), branches: number(baseline[2]) }
      : null,
    rustBaseline: number(rust?.[1]),
    jsGzipBytes: number(jsGzip?.[1]),
    cssKb: number(css?.[1]),
  };
}

export function missingSpecFields(spec) {
  const missing = [];
  if (spec.testsFiles === null || spec.testsCases === null) missing.push(SPEC_FIELD.tests);
  if (!spec.coverage) missing.push(SPEC_FIELD.coverage);
  if (!spec.coverageBaseline) missing.push(SPEC_FIELD.coverageBaseline);
  if (spec.rustBaseline === null) missing.push(SPEC_FIELD.rustBaseline);
  if (spec.jsGzipBytes === null) missing.push(SPEC_FIELD.jsGzipBytes);
  if (spec.cssKb === null) missing.push(SPEC_FIELD.cssKb);
  return missing;
}

function drift(code, message) {
  return { code, message };
}

/** Rust 基线文件把指标放在 `metrics.lines`；同时兼容旧的顶层写法。 */
function rustBaselineLines(file) {
  const value = file?.metrics?.lines ?? file?.lines;
  return Number.isFinite(value) ? value : null;
}

export function missingBaselineArtifacts(coverageBaseline, rustBaseline) {
  const violations = [];
  const metrics = coverageBaseline?.metrics;
  const metricsValid =
    metrics !== null &&
    typeof metrics === 'object' &&
    ['lines', 'statements', 'functions', 'branches'].every((metric) =>
      Number.isFinite(metrics[metric]),
    );
  if (!metricsValid) {
    violations.push(
      drift(
        'COVERAGE_BASELINE_MISSING',
        '缺少有效的覆盖率基线 docs/baselines/coverage.json（基线缺失不等于无漂移，按失败处理）',
      ),
    );
  }
  if (rustBaselineLines(rustBaseline) === null) {
    violations.push(
      drift(
        'RUST_BASELINE_MISSING',
        '缺少有效的 Rust 覆盖率基线 docs/baselines/rust-coverage.json（按失败处理）',
      ),
    );
  }
  return violations;
}

export function compareSpecWithBaseline(spec, coverageBaseline, rustBaseline) {
  const violations = [];

  if (spec.coverageBaseline && coverageBaseline) {
    for (const metric of ['lines', 'branches']) {
      const specValue = spec.coverageBaseline[metric];
      const fileValue = coverageBaseline[metric];
      if (typeof fileValue === 'number' && Math.abs(specValue - fileValue) > 0.0001) {
        violations.push(
          drift(
            'COVERAGE_BASELINE',
            `覆盖率差量基线 ${metric}：规格 ${specValue}% ≠ docs/baselines/coverage.json ${fileValue}%`,
          ),
        );
      }
    }
  }

  if (spec.rustBaseline !== null && typeof rustBaseline?.lines === 'number') {
    if (Math.abs(spec.rustBaseline - rustBaseline.lines) > 0.0001) {
      violations.push(
        drift(
          'RUST_BASELINE',
          `Rust 行覆盖率基线：规格 ${spec.rustBaseline}% ≠ docs/baselines/rust-coverage.json ${rustBaseline.lines}%`,
        ),
      );
    }
  }

  if (spec.coverage && coverageBaseline) {
    const tolerance = { lines: 0, statements: 0.5, functions: 0.5, branches: 0.5 };
    for (const metric of ['lines', 'statements', 'functions', 'branches']) {
      const fileValue = coverageBaseline[metric];
      if (typeof fileValue !== 'number') continue;
      if (spec.coverage[metric] < fileValue - tolerance[metric] - 0.0001) {
        violations.push(
          drift(
            'COVERAGE_SPEC_STALE',
            `覆盖率 ${metric}：规格写的 ${spec.coverage[metric]}% 低于基线 ${fileValue}%，规格数字已过期`,
          ),
        );
      }
    }
  }

  return violations;
}

export function compareSpecWithMeasured(spec, measured) {
  const violations = [];

  if (measured.coverage && spec.coverage) {
    for (const metric of ['lines', 'statements', 'functions', 'branches']) {
      const actual = measured.coverage[metric];
      const stated = spec.coverage[metric];
      if (typeof actual === 'number' && Math.abs(actual - stated) > COVERAGE_TOLERANCE) {
        violations.push(
          drift('COVERAGE_MEASURED', `覆盖率 ${metric}：规格 ${stated}% ≠ 实测 ${actual}%`),
        );
      }
    }
  }

  if (measured.bundle) {
    if (
      spec.jsGzipBytes !== null &&
      Math.abs(measured.bundle.jsGzip - spec.jsGzipBytes) >
        bundleTolerance(spec.jsGzipBytes, BUNDLE_JS_MIN_TOLERANCE, 0.01)
    ) {
      violations.push(
        drift(
          'BUNDLE_JS',
          `初始 JS 体积：规格 ${spec.jsGzipBytes} B ≠ 实测 ${measured.bundle.jsGzip} B`,
        ),
      );
    }
    const cssKb = measured.bundle.cssGzip / 1024;
    if (
      spec.cssKb !== null &&
      Math.abs(cssKb - spec.cssKb) > bundleTolerance(spec.cssKb, BUNDLE_CSS_MIN_TOLERANCE, 0.02)
    ) {
      violations.push(
        drift('BUNDLE_CSS', `初始 CSS 体积：规格 ${spec.cssKb} kB ≠ 实测 ${cssKb.toFixed(2)} kB`),
      );
    }
  }

  if (measured.tests) {
    if (spec.testsFiles !== null && measured.tests.files !== spec.testsFiles) {
      violations.push(
        drift(
          'TEST_FILES',
          `测试文件数：规格 ${spec.testsFiles} ≠ 源码声明 ${measured.tests.files}`,
        ),
      );
    }
    if (spec.testsCases !== null && measured.tests.cases !== spec.testsCases) {
      violations.push(
        drift(
          'TEST_CASES',
          `用例声明数：规格 ${spec.testsCases} ≠ 源码声明 ${measured.tests.cases}`,
        ),
      );
    }
  }

  return violations;
}

export function coverageGuard({ coverage, baseline, final }) {
  const problems = [];
  const warnings = [];
  // 基线是仓库内的受控事实：缺失或损坏时必须阻断，不能把"没有比较对象"当成通过。
  const baselineValid =
    baseline &&
    typeof baseline === 'object' &&
    ['lines', 'statements', 'functions', 'branches'].every((metric) =>
      Number.isFinite(baseline[metric]),
    );
  if (!baselineValid) {
    problems.push('覆盖率基线缺失或损坏：docs/baselines/coverage.json');
  }
  if (!coverage) {
    const message = '覆盖率未校验：缺少 coverage/coverage-summary.json';
    if (final) {
      problems.push(`${message}，请先跑 pnpm test:coverage`);
    } else {
      warnings.push(`${message}（日常口径不跑 pnpm test:coverage；发布前 --release 必须补齐）`);
    }
    return { problems, warnings };
  }
  for (const metric of ['lines', 'statements', 'functions', 'branches']) {
    const next = coverage.total?.[metric]?.pct;
    const prev = baseline?.[metric];
    if (typeof next === 'number' && typeof prev === 'number' && next < prev) {
      problems.push(`覆盖率 ${metric} ${next}% 低于基线 ${prev}%`);
    }
  }
  return { problems, warnings };
}

export function countStaticTests(root) {
  let files = 0;
  let cases = 0;
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules') continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (/\.test\.(ts|tsx)$/.test(name)) {
        files += 1;
        cases += staticTestCount(readFileSync(full, 'utf8')).declarations;
      }
    }
  };
  for (const dir of ['src', 'tests']) walk(join(root, dir));
  return { files, cases };
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const spec = readPromptBaselines(readFileSync(join(root, 'Prompt.md'), 'utf8'));
  const coverageBaselineFile = readJson(join(root, 'docs/baselines/coverage.json'));
  const rustBaselineFile = readJson(join(root, 'docs/baselines/rust-coverage.json'));

  const violations = [];
  const skipped = [];

  const missing = missingSpecFields(spec);
  for (const field of missing) {
    violations.push(drift('SPEC_MISSING', `Prompt.md 第七节缺少可解析的${field}`));
  }

  violations.push(...missingBaselineArtifacts(coverageBaselineFile, rustBaselineFile));

  violations.push(
    ...compareSpecWithBaseline(spec, coverageBaselineFile?.metrics, {
      lines: rustBaselineLines(rustBaselineFile),
    }),
  );

  const measured = { tests: countStaticTests(root) };

  const coverageSummary = readJson(join(root, 'coverage/coverage-summary.json'));
  if (coverageSummary?.total) {
    measured.coverage = {
      lines: coverageSummary.total.lines?.pct,
      statements: coverageSummary.total.statements?.pct,
      functions: coverageSummary.total.functions?.pct,
      branches: coverageSummary.total.branches?.pct,
    };
  } else {
    skipped.push('coverage（缺少 coverage/coverage-summary.json，先跑 pnpm test:coverage）');
  }

  const assets = measureAssets(join(root, 'dist/assets'));
  if (assets.js.length > 0 && assets.css.length > 0) {
    measured.bundle = {
      jsGzip: assets.js.reduce((sum, item) => sum + item.gzip, 0),
      cssGzip: assets.css.reduce((sum, item) => sum + item.gzip, 0),
    };
  } else {
    skipped.push('bundle（缺少 dist/assets，先跑 pnpm build）');
  }

  violations.push(...compareSpecWithMeasured(spec, measured));

  if (violations.length > 0) {
    for (const item of violations)
      process.stderr.write(`BASELINE_DRIFT ${item.code} ${item.message}\n`);
    process.exit(1);
  }

  for (const item of skipped) process.stdout.write(`baseline: skip ${item}\n`);
  process.stdout.write(
    `baseline: ok (覆盖率基线 ${spec.coverageBaseline.lines}%/${spec.coverageBaseline.branches}%、Rust ${spec.rustBaseline}%、用例 ${measured.tests.cases} 个）\n`,
  );
}
