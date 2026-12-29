#!/usr/bin/env node
/** 性能实测结果判定（ADR 0066）：对照 quality-gates.perf 预算打印 PASS/OVER 表。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readQualityGates, repoRoot } from './bench/launch-harness.mjs';

const METRICS = {
  launch: { budgetKey: 'coldStartMs', valueKey: 'medianMs', label: 'median' },
  firstPaint: { budgetKey: 'firstPaintMs', valueKey: 'medianMs', label: 'median' },
  indexLoad: { budgetKey: 'indexLoad100kMs', valueKey: 'medianMs', label: 'median' },
  retrieval: { budgetKey: 'retrievalP95_100kMs', valueKey: 'p95Ms', label: 'p95' },
};

function isPositive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isPositiveInt(value) {
  return Number.isInteger(value) && value > 0;
}

/** 取当前 HEAD 提交号，用于把性能证据绑定到正在发布的代码。 */
export function gitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

/**
 * 性能证据必须来自当前代码：result.commit 必须等于 expectedCommit（HEAD），
 * 否则旧数据不能为新提交背书。返回违规码；无需绑定（expectedCommit 为空）或匹配时返回 null。
 */
export function perfCommitViolation(resultCommit, expectedCommit) {
  if (!expectedCommit) return null;
  if (!resultCommit || resultCommit !== expectedCommit) return 'PERF_COMMIT_STALE';
  return null;
}

/** 校验结果 JSON 的结构、数值、预算与 verdict 一致性；返回违规列表（空 = 合法）。 */
export function validatePerfResult(result, perf, { expectedCommit = null } = {}) {
  const violations = [];
  if (typeof result !== 'object' || result === null || Array.isArray(result)) {
    return ['RESULT_NOT_OBJECT'];
  }
  if (typeof result.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(result.date)) {
    violations.push('DATE_INVALID');
  }
  if (typeof result.commit !== 'string' || !/^[0-9a-f]{7,40}$/.test(result.commit)) {
    violations.push('COMMIT_INVALID');
  }
  const stale = perfCommitViolation(result.commit, expectedCommit);
  if (stale) violations.push(stale);
  if (typeof result.node !== 'string' || result.node.trim() === '') violations.push('NODE_INVALID');
  if (typeof result.os !== 'string' || result.os.trim() === '') violations.push('OS_INVALID');
  if (typeof result.cpu !== 'string' || result.cpu.trim() === '') violations.push('CPU_INVALID');
  if (JSON.stringify(result).includes('/Users/')) violations.push('ABSOLUTE_PATH_LEAK');
  const corpus = result.corpus;
  if (typeof corpus !== 'object' || corpus === null || Array.isArray(corpus)) {
    violations.push('CORPUS_INVALID');
  } else {
    for (const key of ['chunks', 'dim', 'docs']) {
      if (!isPositiveInt(corpus[key])) violations.push(`CORPUS_${key.toUpperCase()}_INVALID`);
    }
    if (perf?.corpusChunks !== undefined && corpus.chunks !== perf.corpusChunks) {
      violations.push('CORPUS_CHUNKS_MISMATCH');
    }
    if (perf?.corpusDim !== undefined && corpus.dim !== perf.corpusDim) {
      violations.push('CORPUS_DIM_MISMATCH');
    }
    if (perf?.corpusDocs !== undefined && corpus.docs !== perf.corpusDocs) {
      violations.push('CORPUS_DOCS_MISMATCH');
    }
  }
  const metrics = result.metrics;
  if (typeof metrics !== 'object' || metrics === null || Array.isArray(metrics)) {
    violations.push('METRICS_INVALID');
    return violations;
  }
  for (const [name, spec] of Object.entries(METRICS)) {
    const metric = metrics[name];
    if (typeof metric !== 'object' || metric === null || Array.isArray(metric)) {
      violations.push(`${name.toUpperCase()}_MISSING`);
      continue;
    }
    if (!Array.isArray(metric.samples) || metric.samples.length === 0) {
      violations.push(`${name.toUpperCase()}_SAMPLES_INVALID`);
    } else if (!metric.samples.every(isPositive)) {
      violations.push(`${name.toUpperCase()}_SAMPLES_INVALID`);
    }
    if (!isPositive(metric[spec.valueKey])) {
      violations.push(`${name.toUpperCase()}_VALUE_INVALID`);
    }
    if (!(perf && isPositive(perf[spec.budgetKey]))) {
      violations.push(`CONFIG_BUDGET_MISSING_${name.toUpperCase()}`);
    } else {
      if (metric.budgetMs !== perf[spec.budgetKey]) {
        violations.push(`${name.toUpperCase()}_BUDGET_MISMATCH`);
      }
      if (isPositive(metric[spec.valueKey])) {
        const expected = metric[spec.valueKey] <= perf[spec.budgetKey] ? 'pass' : 'over';
        if (metric.verdict !== expected) violations.push(`${name.toUpperCase()}_VERDICT_MISMATCH`);
      }
    }
    if (metric.verdict !== 'pass' && metric.verdict !== 'over') {
      violations.push(`${name.toUpperCase()}_VERDICT_INVALID`);
    }
  }
  return [...new Set(violations)];
}

export function findLatestResultFile(resultsDir = join(repoRoot, 'docs/benchmarks/results')) {
  if (!existsSync(resultsDir)) return null;
  const files = readdirSync(resultsDir)
    .filter((name) => name.endsWith('-perf-foundation.json'))
    .sort();
  return files.length === 0 ? null : join(resultsDir, files[files.length - 1]);
}

function main() {
  const explicit = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  const file = explicit ? resolve(process.cwd(), explicit) : findLatestResultFile();
  if (!file || !existsSync(file)) {
    process.stderr.write(
      'perf:check: 找不到 *-perf-foundation.json；先运行 pnpm perf:foundation 或传入结果文件路径\n',
    );
    process.exitCode = 2;
    return;
  }
  let result;
  try {
    result = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    process.stderr.write(
      `perf:check: 结果文件不是合法 JSON：${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 2;
    return;
  }
  const gates = readQualityGates();
  const perf = gates.perf;
  if (!perf) {
    process.stderr.write('perf:check: config/quality-gates.json 缺少 perf 段\n');
    process.exitCode = 2;
    return;
  }
  const violations = validatePerfResult(result, perf, { expectedCommit: gitHead() });
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`PERF_RESULT_INVALID ${item}\n`);
    process.exitCode = 2;
    return;
  }
  let over = 0;
  for (const [name, spec] of Object.entries(METRICS)) {
    const metric = result.metrics[name];
    const observed = metric[spec.valueKey];
    const budget = perf[spec.budgetKey];
    const pass = observed <= budget;
    if (!pass) over += 1;
    process.stdout.write(
      `perf:check ${name.padEnd(11)} ${spec.label}=${observed.toFixed(1)}ms ` +
        `budget=${budget}ms ${pass ? 'PASS' : 'OVER'}\n`,
    );
  }
  if (over > 0) {
    process.stdout.write(`perf:check OVER ${over}/4 项超出预算（详见上表）\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write('perf:check PASS 4/4 项均在预算内\n');
    process.exitCode = 0;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
