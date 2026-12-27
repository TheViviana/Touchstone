#!/usr/bin/env node
/**
 * M3 索引加载（ADR 0066）：release 二进制在隔离工作区真实加载 10 万块索引，
 * 取应用自身 RagIndexStatus.loadMs（经 TOUCHSTONE_PERF_INDEX_LOAD=1 门控钩子打日志）。
 */
import { existsSync, mkdirSync, readdirSync, statSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  assertNoRunningInstance,
  cleanup,
  crashLogs,
  findReleaseBinary,
  hasErrorLine,
  makeIsolation,
  medianOf,
  readLog,
  readPerfBudgets,
  readQualityGates,
  repoRoot,
  round1,
  startApp,
  stopProcess,
} from './bench/launch-harness.mjs';

const LOAD_NEEDLE = 'perf_index_load';
const LOAD_PATTERN = /perf_index_load chunks=(\d+) dim=(\d+) loadMs=(\d+)/;
const LOAD_TIMEOUT_MS = 60_000;
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function parseArgs(argv) {
  let json = false;
  let samples = 3;
  let corpusDir = process.env.TOUCHSTONE_PERF_CORPUS_DIR
    ? resolve(process.env.TOUCHSTONE_PERF_CORPUS_DIR)
    : join(repoRoot, '.touchstone-bench', 'perf-100k');
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--samples') {
      samples = Number(argv[++index]);
      if (!Number.isInteger(samples) || samples < 1) {
        throw new Error(`--samples 必须是正整数：${String(argv[index])}`);
      }
    } else if (arg === '--corpus-dir' || arg === '--workspace') {
      corpusDir = resolve(repoRoot, argv[++index] ?? '');
    } else {
      throw new Error(`未知参数：${arg}（支持 --json、--samples、--corpus-dir）`);
    }
  }
  return { json, samples, corpusDir };
}

function snapshotCorpus(indexDir) {
  const names = ['manifest.json', 'chunks.jsonl', 'vectors.bin'];
  return {
    entries: readdirSync(indexDir).sort(),
    stats: names.map((name) => {
      const stat = statSync(join(indexDir, name));
      return `${name}:${stat.size}:${stat.mtimeMs}`;
    }),
  };
}

async function measureSample(binary, corpusDir, expected) {
  const paths = makeIsolation('index-load');
  let proc = null;
  try {
    mkdirSync(join(paths.workspace, '.touchstone'), { recursive: true });
    symlinkSync(
      join(corpusDir, '.touchstone', 'index'),
      join(paths.workspace, '.touchstone', 'index'),
      'dir',
    );
    proc = startApp(binary, paths, { TOUCHSTONE_PERF_INDEX_LOAD: '1' });
    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    let log = '';
    let match = null;
    while (Date.now() < deadline) {
      log = readLog(paths);
      match = LOAD_PATTERN.exec(log);
      if (match) break;
      if (proc.child.exitCode !== null) break;
      await sleep(10);
    }
    if (!match) {
      throw new Error(
        `${LOAD_TIMEOUT_MS}ms 内日志未出现可解析的 ${LOAD_NEEDLE}（${proc.output()}；日志尾部 ${log.slice(-200)}）`,
      );
    }
    if (log.includes('索引重载失败') || hasErrorLine(log)) {
      throw new Error('索引加载日志出现失败或 [ERROR] 级行');
    }
    const chunks = Number(match[1]);
    const dim = Number(match[2]);
    const loadMs = Number(match[3]);
    if (chunks !== expected.chunks || dim !== expected.dim) {
      throw new Error(
        `索引加载规模不符：chunks=${chunks} dim=${dim}，期望 ${expected.chunks}/${expected.dim}`,
      );
    }
    await stopProcess(proc, 5000);
    const crashes = crashLogs(paths);
    if (crashes.length > 0) throw new Error(`产生崩溃日志：${crashes.join(', ')}`);
    return loadMs;
  } finally {
    if (proc && proc.child.exitCode === null) proc.child.kill('SIGKILL');
    cleanup(paths);
  }
}

async function main() {
  const { json, samples: sampleCount, corpusDir } = parseArgs(process.argv.slice(2));
  const indexDir = join(corpusDir, '.touchstone', 'index');
  for (const name of ['manifest.json', 'chunks.jsonl', 'vectors.bin']) {
    if (!existsSync(join(indexDir, name))) {
      throw new Error(`缺少合成语料文件 ${name}；请先运行 pnpm perf:corpus`);
    }
  }
  const gates = readQualityGates();
  const budgets = readPerfBudgets();
  const expected = {
    chunks: gates.perf?.corpusChunks ?? 100_000,
    dim: gates.perf?.corpusDim ?? 1024,
  };
  const budgetMs = budgets.indexLoad100kMs;
  const binary = findReleaseBinary();
  assertNoRunningInstance();
  const before = snapshotCorpus(indexDir);
  const samples = [];
  for (let index = 0; index < sampleCount; index += 1) {
    samples.push(await measureSample(binary, corpusDir, expected));
  }
  const after = snapshotCorpus(indexDir);
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    throw new Error('语料索引目录在测量期间被修改；perf:index-load 必须只读使用语料');
  }
  const medianMs = round1(medianOf(samples));
  const metric = {
    name: 'indexLoad',
    samples,
    medianMs,
    maxMs: Math.max(...samples),
    budgetMs,
    verdict: medianMs <= budgetMs ? 'pass' : 'over',
    chunks: expected.chunks,
    dim: expected.dim,
  };
  if (json) {
    process.stdout.write(`${JSON.stringify(metric, null, 2)}\n`);
  } else {
    process.stdout.write(
      `perf:index-load samples=[${samples.join(', ')}] median=${metric.medianMs}ms ` +
        `max=${metric.maxMs}ms budget=${budgetMs}ms chunks=${expected.chunks} dim=${expected.dim} ` +
        `verdict=${metric.verdict.toUpperCase()}\n`,
    );
  }
  process.exitCode = metric.verdict === 'pass' ? 0 : 1;
}

main().catch((error) => {
  process.stderr.write(
    `perf:index-load: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
});
