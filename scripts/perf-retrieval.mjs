#!/usr/bin/env node
/**
 * M4 10 万块检索 p95（ADR 0066）：只读桥加载预建合成索引 + 合成查询嵌入，
 * 复用现有 `scripts/perf-rag.mjs` 打 `/search` 20 轮，验证默认检索管线耗时。
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import {
  readPerfBudgets,
  readQualityGates,
  repoRoot,
  waitForExit,
} from './bench/launch-harness.mjs';

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function parseArgs(argv) {
  let json = false;
  let corpusDir = process.env.TOUCHSTONE_PERF_CORPUS_DIR
    ? resolve(process.env.TOUCHSTONE_PERF_CORPUS_DIR)
    : join(repoRoot, '.touchstone-bench', 'perf-100k');
  let rounds = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--corpus-dir') {
      corpusDir = resolve(repoRoot, argv[++index] ?? '');
    } else if (arg === '--rounds') {
      rounds = Number(argv[++index]);
      if (!Number.isInteger(rounds) || rounds < 1) {
        throw new Error(`--rounds 必须是正整数：${String(argv[index])}`);
      }
    } else {
      throw new Error(`未知参数：${arg}（支持 --json、--corpus-dir、--rounds）`);
    }
  }
  return { json, corpusDir, rounds };
}

function freePort() {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((error) => (error ? rejectPort(error) : resolvePort(port)));
    });
  });
}

async function waitForHealth(baseUrl, child, getOutput) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`内置桥提前退出（${getOutput()}）`);
    }
    try {
      const response = await fetch(`${baseUrl}/health`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) return await response.json();
    } catch {
      // 尚未就绪，继续轮询。
    }
    await sleep(100);
  }
  throw new Error(`内置桥 60s 内未就绪（${getOutput()}）`);
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  const exit = await waitForExit(child, 5000);
  if (exit.timedOut) child.kill('SIGKILL');
}

function runPerfRag(env) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, ['scripts/perf-rag.mjs', '--json'], {
      cwd: repoRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', rejectRun);
    child.on('exit', (code) => {
      if (code !== 0 && code !== 1) {
        rejectRun(new Error(`perf-rag 退出码 ${code}：${stderr.trim() || stdout.trim()}`));
        return;
      }
      try {
        resolveRun(JSON.parse(stdout));
      } catch (error) {
        rejectRun(
          new Error(
            `perf-rag 输出不是合法 JSON：${error instanceof Error ? error.message : String(error)}（${stdout.trim()}）`,
          ),
        );
      }
    });
  });
}

async function main() {
  const { json, corpusDir, rounds: roundsOverride } = parseArgs(process.argv.slice(2));
  const indexDir = join(corpusDir, '.touchstone', 'index');
  if (!existsSync(join(indexDir, 'vectors.bin'))) {
    throw new Error('缺少合成语料索引；请先运行 pnpm perf:corpus');
  }
  const gates = readQualityGates();
  const budgets = readPerfBudgets();
  const expected = {
    chunks: gates.perf?.corpusChunks ?? 100_000,
    dim: gates.perf?.corpusDim ?? 1024,
  };
  const rounds = roundsOverride ?? gates.perf?.retrievalRounds ?? 20;
  const budgetMs = budgets.retrievalP95_100kMs;
  const query = process.env.PERF_QUERY ?? '备份策略';
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let stdout = '';
  let stderr = '';
  const bridge = spawn(
    process.execPath,
    [
      'scripts/rag-builtin-bridge.mjs',
      '--index-dir',
      indexDir,
      '--synthetic-embed',
      '--port',
      String(port),
    ],
    { cwd: repoRoot, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  bridge.stdout.on('data', (chunk) => {
    stdout += String(chunk);
  });
  bridge.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });
  const output = () => `stdout=${stdout.trim()} stderr=${stderr.trim()}`;
  try {
    const health = await waitForHealth(baseUrl, bridge, output);
    if (
      health.ok !== true ||
      health.engine !== 'builtin' ||
      health.chunks !== expected.chunks ||
      health.dim !== expected.dim ||
      health.embed !== 'synthetic' ||
      health.source !== 'index' ||
      health.mode !== 'vector+bm25'
    ) {
      throw new Error(`桥 /health 不符合预期：${JSON.stringify(health)}`);
    }
    if (health.rerank !== null || !stdout.includes('重排 未启用')) {
      throw new Error(`默认检索配置应禁用重排：${JSON.stringify({ rerank: health.rerank })}`);
    }
    const rag = await runPerfRag({
      ...process.env,
      TOUCHSTONE_RAG_URL: baseUrl,
      PERF_ROUNDS: String(rounds),
      PERF_P95_MS: String(budgetMs),
      PERF_QUERY: query,
    });
    const metric = {
      name: 'retrieval',
      samples: rag.samples,
      p95Ms: rag.p95Ms,
      minMs: rag.minMs,
      avgMs: rag.avgMs,
      maxMs: rag.maxMs,
      rounds: rag.rounds,
      query: rag.query,
      chunks: health.chunks,
      dim: health.dim,
      embed: health.embed,
      topK: 8,
      pool: 40,
      rerank: false,
      budgetMs,
      verdict: rag.p95Ms <= budgetMs ? 'pass' : 'over',
    };
    if (json) {
      process.stdout.write(`${JSON.stringify(metric, null, 2)}\n`);
    } else {
      process.stdout.write(
        `perf:retrieval p95=${metric.p95Ms.toFixed(1)}ms min=${metric.minMs.toFixed(1)}ms ` +
          `avg=${metric.avgMs.toFixed(1)}ms max=${metric.maxMs.toFixed(1)}ms rounds=${metric.rounds} ` +
          `query=${query} chunks=${metric.chunks} embed=${metric.embed} budget=${budgetMs}ms ` +
          `verdict=${metric.verdict.toUpperCase()}\n`,
      );
    }
    process.exitCode = metric.verdict === 'pass' ? 0 : 1;
  } finally {
    await stopChild(bridge);
  }
}

main().catch((error) => {
  process.stderr.write(
    `perf:retrieval: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
});
