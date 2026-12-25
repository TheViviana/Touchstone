import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);
const ALLOWED_DROP = CONFIG.coverage.maxDropPoints;
const LINE_ALLOWED_DROP = CONFIG.coverage.lineMaxDropPoints ?? 0;

/**
 * 行覆盖率是单向棘轮（ADR 0010）：任何下降即红；语句/函数/分支保留 0.5pp
 * 容差，避免分支统计噪声逼着改基线。
 */
export function compareCoverage(
  current,
  baseline,
  options = { maxDropPoints: ALLOWED_DROP, lineMaxDropPoints: LINE_ALLOWED_DROP },
) {
  const violations = [];
  for (const metric of ['lines', 'statements', 'functions', 'branches']) {
    const next = current[metric] ?? 0;
    const prev = baseline[metric] ?? 0;
    const allowed = metric === 'lines' ? options.lineMaxDropPoints : options.maxDropPoints;
    if (next < prev - allowed) {
      violations.push({ metric, previous: prev, current: next });
    }
  }
  return violations;
}

/**
 * 覆盖率基线必须是四项指标都齐全的有限数值；缺失/损坏返回 null，
 * 由调用方按失败处理——"没有基线"不能解释成"没有下降"。
 */
export function parseBaselineCoverage(raw) {
  try {
    const metrics = JSON.parse(raw)?.metrics;
    if (metrics === null || typeof metrics !== 'object') return null;
    const keys = ['lines', 'statements', 'functions', 'branches'];
    if (!keys.every((key) => Number.isFinite(metrics[key]))) return null;
    return metrics;
  } catch {
    return null;
  }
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
  const baseline = existsSync(baselinePath)
    ? parseBaselineCoverage(readFileSync(baselinePath, 'utf8'))
    : null;
  if (!baseline) {
    process.stderr.write(
      'coverage-delta: 覆盖率基线缺失或损坏（docs/baselines/coverage.json），棘轮无法比较，按失败处理\n',
    );
    process.exit(1);
  }

  const currentRaw = JSON.parse(readFileSync(currentPath, 'utf8')).total;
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
