#!/usr/bin/env node
/**
 * 性能实测统一编排（ADR 0066）：串行跑 M1–M4，汇总写
 * `docs/benchmarks/results/<YYYY-MM-DD>-perf-foundation.json`。
 * 指标超预算仍退出 0（记录证据优先）；仅测量基础设施失败才非 0。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import {
  findReleaseBinary,
  readPerfBudgets,
  readQualityGates,
  repoRoot,
} from './bench/launch-harness.mjs';

const STEP_ARGS = {
  launch: ['scripts/perf-launch.mjs', '--json'],
  'first-paint': ['scripts/perf-first-paint.mjs', '--json'],
  'index-load': ['scripts/perf-index-load.mjs', '--json'],
  retrieval: ['scripts/perf-retrieval.mjs', '--json'],
};
const RESULT_KEYS = {
  launch: 'launch',
  'first-paint': 'firstPaint',
  'index-load': 'indexLoad',
  retrieval: 'retrieval',
};
const ALL_STEPS = ['launch', 'first-paint', 'index-load', 'retrieval'];

function parseArgs(argv) {
  let only = null;
  let corpusDir = join(repoRoot, '.touchstone-bench', 'perf-100k');
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      json = true;
    } else if (arg.startsWith('--only=')) {
      only = arg
        .slice('--only='.length)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      for (const item of only) {
        if (!ALL_STEPS.includes(item)) throw new Error(`--only 含未知步骤：${item}`);
      }
    } else if (arg === '--corpus-dir') {
      corpusDir = resolve(repoRoot, argv[++index] ?? '');
    } else {
      throw new Error(`未知参数：${arg}（支持 --only=...、--corpus-dir、--json）`);
    }
  }
  return { only: only ?? ALL_STEPS, corpusDir, json };
}

function runCommand(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, encoding: 'utf8' });
  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    status: result.status,
    error: result.error,
  };
}

function localDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function environmentInfo() {
  const commit = runCommand('git', ['rev-parse', '--short', 'HEAD']).stdout.trim();
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error('无法读取 git 提交号');
  let os = '';
  let cpu = '';
  if (process.platform === 'darwin') {
    os = runCommand('sw_vers', ['-productVersion']).stdout.trim();
    cpu = runCommand('sysctl', ['-n', 'machdep.cpu.brand_string']).stdout.trim();
  }
  return {
    date: localDate(),
    commit,
    node: process.version,
    os: os || `${process.platform} ${process.release?.name ?? ''}`.trim(),
    cpu: cpu || cpus()[0]?.model?.trim() || 'unknown',
  };
}

function runStep(step, corpusDir) {
  const [script, ...rest] = STEP_ARGS[step];
  const args = [...rest];
  if (step === 'index-load' || step === 'retrieval') {
    args.push('--corpus-dir', corpusDir);
  }
  const result = runCommand(process.execPath, [script, ...args]);
  if (result.error) throw new Error(`${step} 启动失败：${result.error.message}`);
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(
      `${step} 测量基础设施失败（exit=${String(result.status)}）：${result.stderr.trim() || result.stdout.trim()}`,
    );
  }
  let metric;
  try {
    metric = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(
      `${step} 输出不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  return metric;
}

function main() {
  const { only, corpusDir, json } = parseArgs(process.argv.slice(2));
  const gates = readQualityGates();
  const budgets = readPerfBudgets();
  const perf = gates.perf;
  if (!perf) throw new Error('config/quality-gates.json 缺少 perf 段');
  const corpusIndex = join(corpusDir, '.touchstone', 'index');
  for (const name of ['manifest.json', 'chunks.jsonl', 'vectors.bin']) {
    if (!existsSync(join(corpusIndex, name))) {
      throw new Error(`缺少合成语料 ${name}；请先运行 pnpm perf:corpus`);
    }
  }
  if (only.includes('launch') || only.includes('index-load')) findReleaseBinary();
  const metrics = {};
  for (const step of only) {
    process.stdout.write(`perf:foundation 运行 ${step}…\n`);
    metrics[RESULT_KEYS[step]] = runStep(step, corpusDir);
  }
  for (const [name, metric] of Object.entries(metrics)) {
    const value = name === 'retrieval' ? metric.p95Ms : metric.medianMs;
    process.stdout.write(
      `perf:foundation ${name.padEnd(11)} ${value.toFixed(1)}ms / budget ${metric.budgetMs}ms ` +
        `${metric.verdict === 'pass' ? 'PASS' : 'OVER'}\n`,
    );
  }
  const env = environmentInfo();
  const result = {
    ...env,
    corpus: {
      chunks: perf.corpusChunks,
      dim: perf.corpusDim,
      docs: perf.corpusDocs,
    },
    metrics,
  };
  if (only.length === ALL_STEPS.length) {
    const outDir = join(repoRoot, 'docs/benchmarks/results');
    mkdirSync(outDir, { recursive: true });
    const outFile = join(outDir, `${env.date}-perf-foundation.json`);
    writeFileSync(outFile, `${JSON.stringify(result, null, 2)}\n`);
    process.stdout.write(
      `perf:foundation 已写入 ${outFile.slice(repoRoot.length + 1)} ` +
        `（预算 ${budgets.coldStartMs}/${budgets.firstPaintMs}/${budgets.indexLoad100kMs}/${budgets.retrievalP95_100kMs} ms）\n`,
    );
  } else {
    process.stdout.write('perf:foundation 仅跑了部分指标，未写入结果文件\n');
  }
  if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

try {
  main();
} catch (error) {
  process.stderr.write(
    `perf:foundation: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
}
