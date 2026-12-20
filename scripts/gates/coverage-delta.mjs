import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);
const ALLOWED_DROP = CONFIG.coverage.maxDropPoints;

export function compareCoverage(current, baseline) {
  const violations = [];
  for (const metric of ['lines', 'statements', 'functions', 'branches']) {
    const next = current[metric] ?? 0;
    const prev = baseline[metric] ?? 0;
    if (next < prev - ALLOWED_DROP) {
      violations.push({ metric, previous: prev, current: next });
    }
  }
  return violations;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const currentPath = join(process.cwd(), 'coverage/coverage-summary.json');
  const baselinePath = join(process.cwd(), 'docs/baselines/coverage.json');

  if (!existsSync(currentPath)) {
    process.stderr.write(
      'coverage-delta: 缺少 coverage/coverage-summary.json，请先跑 test:coverage\n',
    );
    process.exit(1);
  }
  if (!existsSync(baselinePath)) {
    process.stdout.write('coverage-delta: 无基线，跳过\n');
    process.exit(0);
  }

  const currentRaw = JSON.parse(readFileSync(currentPath, 'utf8')).total;
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')).metrics ?? {};
  const hasCode = (currentRaw.lines?.total ?? 0) > 0;
  const current = Object.fromEntries(
    ['lines', 'statements', 'functions', 'branches'].map((metric) => [
      metric,
      hasCode ? (currentRaw[metric]?.pct ?? 0) : 0,
    ]),
  );
  const violations = compareCoverage(current, baseline);
  if (violations.length > 0) {
    for (const item of violations) {
      process.stderr.write(`COVERAGE_DROP ${item.metric} ${item.previous}% -> ${item.current}%\n`);
    }
    process.exit(1);
  }
  process.stdout.write(
    `coverage-delta: ok (lines ${current.lines}%, baseline ${baseline.lines ?? 0}%)\n`,
  );
}
