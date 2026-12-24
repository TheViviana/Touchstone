import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);
/** 与 JS 行覆盖率一致：默认 0 容差（ADR 0010），任何下降即红。 */
const TOLERANCE = CONFIG.coverage.rustMaxDropPoints ?? 0;

/**
 * 比较与显示统一用 4 位截断（ADR 0010 修订）：实测与基线都先截断到 4 位小数再比。
 * 基线按约定写「实测的 4 位截断值」，这样实测多出的尾数（如 77.722567%）不会因显示成
 * 77.7226% 而被反判「低于基线 77.7226%（差 0pp）」；`+ 1e-9` 抵消二进制浮点误差
 * （例如 72.71 * 10000 = 727099.9999999999）。
 */
const SCALE = 10_000;

function trunc4(value) {
  return Math.floor((Number(value) + 1e-9) * SCALE) / SCALE;
}

/** 4 位精度：两位小数会把 72.7126 与 72.7120 都打成 72.71，报"72.71 低于 72.71"自相矛盾。 */
function pct(value) {
  return `${trunc4(value).toFixed(4)}%`;
}

export function compareCoverage(current, baseline, tolerance = TOLERANCE) {
  const violations = [];
  const cur = trunc4(current.lines);
  const base = trunc4(baseline.lines);
  const delta = Number((cur - base).toFixed(4));
  if (cur + tolerance < base) {
    violations.push(
      `lines ${pct(cur)} 低于基线 ${pct(base)}（差 ${delta}pp，允许 ${tolerance}pp；实测原值 ${Number(current.lines).toFixed(6)}%）`,
    );
  }
  return violations;
}

export function readCoverageTotals(report) {
  const totals = report?.data?.[0]?.totals;
  if (!totals) throw new Error('RUST_COV_REPORT_INVALID');
  return { lines: totals.lines.percent };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  mkdirSync(join(root, 'coverage'), { recursive: true });
  execFileSync(
    'cargo',
    [
      'llvm-cov',
      '--locked',
      '--manifest-path',
      'src-tauri/Cargo.toml',
      '--summary-only',
      '--json',
      '--output-path',
      'coverage/rust-coverage.json',
    ],
    { cwd: root, stdio: 'inherit' },
  );

  const report = JSON.parse(readFileSync(join(root, 'coverage/rust-coverage.json'), 'utf8'));
  const current = readCoverageTotals(report);
  const baselinePath = join(root, 'docs/baselines/rust-coverage.json');
  if (!existsSync(baselinePath)) {
    process.stderr.write('RUST_COV_BASELINE_MISSING docs/baselines/rust-coverage.json\n');
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')).metrics;
  const violations = compareCoverage(current, baseline);
  if (violations.length > 0) {
    for (const violation of violations) {
      process.stderr.write(`RUST_COV ${violation}\n`);
    }
    process.exit(1);
  }
  process.stdout.write(
    `rust-coverage: ok (lines ${pct(current.lines)}, baseline ${pct(baseline.lines)})\n`,
  );
}
