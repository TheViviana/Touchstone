#!/usr/bin/env node
/**
 * M2 首屏渲染（Chromium 代理，ADR 0066）：
 * 用 `vite preview` 托管同一份 `dist/`，在 Chromium 新 context（冷缓存）里从导航到主壳可见计时。
 * 这是前端首屏的代理口径，不是 macOS WKWebView 实测。
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import {
  medianOf,
  readPerfBudgets,
  repoRoot,
  round1,
  waitForExit,
} from './bench/launch-harness.mjs';

const SHELL_SELECTOR = '[data-testid="nav-chat"]';
const READY_TIMEOUT_MS = 30_000;
const VISIBLE_TIMEOUT_MS = 10_000;
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function parseArgs(argv) {
  let json = false;
  let rounds = 3;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--rounds') {
      rounds = Number(argv[++index]);
      if (!Number.isInteger(rounds) || rounds < 1) {
        throw new Error(`--rounds 必须是正整数：${String(argv[index])}`);
      }
    } else {
      throw new Error(`未知参数：${arg}（支持 --json、--rounds）`);
    }
  }
  return { json, rounds };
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

async function waitForPreview(url, child, getOutput) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`vite preview 提前退出（${getOutput()}）`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      // 尚未监听，继续轮询。
    }
    await sleep(100);
  }
  throw new Error(`vite preview ${READY_TIMEOUT_MS}ms 内未就绪（${getOutput()}）`);
}

async function stopPreview(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  const exit = await waitForExit(child, 3000);
  if (exit.timedOut) child.kill('SIGKILL');
}

async function main() {
  const { json, rounds } = parseArgs(process.argv.slice(2));
  if (!existsSync(join(repoRoot, 'dist/index.html'))) {
    throw new Error('缺少 dist/ 构建产物；请先运行 pnpm build');
  }
  const budgetMs = readPerfBudgets().firstPaintMs;
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/`;
  let stdout = '';
  let stderr = '';
  const preview = spawn(
    'pnpm',
    ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: repoRoot, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  preview.stdout.on('data', (chunk) => {
    stdout += String(chunk);
  });
  preview.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });
  const output = () => `stdout=${stdout.trim()} stderr=${stderr.trim()}`;
  let browser = null;
  try {
    await waitForPreview(url, preview, output);
    browser = await chromium.launch({ headless: true });
    const samples = [];
    for (let round = 0; round < rounds; round += 1) {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 820 },
        deviceScaleFactor: 1,
      });
      try {
        const page = await context.newPage();
        const started = performance.now();
        await page.goto(url, { waitUntil: 'commit', timeout: VISIBLE_TIMEOUT_MS });
        await page
          .locator(SHELL_SELECTOR)
          .waitFor({ state: 'visible', timeout: VISIBLE_TIMEOUT_MS });
        samples.push(round1(performance.now() - started));
      } catch (error) {
        throw new Error(
          `第 ${round + 1} 轮首屏测量失败：${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      } finally {
        await context.close();
      }
    }
    const medianMs = round1(medianOf(samples));
    const metric = {
      name: 'firstPaint',
      samples,
      medianMs,
      maxMs: round1(Math.max(...samples)),
      budgetMs,
      verdict: medianMs <= budgetMs ? 'pass' : 'over',
      channel: 'chromium-proxy',
    };
    if (json) {
      process.stdout.write(`${JSON.stringify(metric, null, 2)}\n`);
    } else {
      process.stdout.write(
        `perf:first-paint samples=[${samples.map((value) => value.toFixed(1)).join(', ')}] ` +
          `median=${metric.medianMs}ms max=${metric.maxMs}ms budget=${budgetMs}ms ` +
          `verdict=${metric.verdict.toUpperCase()} channel=chromium-proxy\n`,
      );
    }
    process.exitCode = metric.verdict === 'pass' ? 0 : 1;
  } finally {
    if (browser) await browser.close();
    await stopPreview(preview);
  }
}

main().catch((error) => {
  process.stderr.write(
    `perf:first-paint: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
});
