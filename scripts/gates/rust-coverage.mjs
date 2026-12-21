import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TOLERANCE = 0.5;

export function compareCoverage(current, baseline, tolerance = TOLERANCE) {
  const violations = [];
  if (current.lines + tolerance < baseline.lines) {
    violations.push(
      `lines ${current.lines.toFixed(2)}% 低于基线 ${baseline.lines.toFixed(2)}% 超过 ${tolerance}pp`,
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
  process.stdout.write(`rust-coverage: ok (lines ${current.lines.toFixed(2)}%)\n`);
}
