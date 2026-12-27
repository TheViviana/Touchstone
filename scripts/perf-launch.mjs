#!/usr/bin/env node
/** M1 冷启动到可交互（release，ADR 0066）：从 spawn 到日志出现 IPC 就绪，外部单调时钟计时。 */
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
  round1,
  startApp,
  stopProcess,
  waitForLog,
} from './bench/launch-harness.mjs';

const READY_NEEDLE = 'IPC 就绪：config_load';
const SPAWN_TIMEOUT_MS = 15_000;

function parseArgs(argv) {
  let json = false;
  let samples = 5;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--samples') {
      samples = Number(argv[++index]);
      if (!Number.isInteger(samples) || samples < 1) {
        throw new Error(`--samples 必须是正整数：${String(argv[index])}`);
      }
    } else {
      throw new Error(`未知参数：${arg}（支持 --json、--samples）`);
    }
  }
  return { json, samples };
}

async function measureSample(binary, label) {
  const paths = makeIsolation('launch');
  let proc = null;
  try {
    const started = performance.now();
    proc = startApp(binary, paths);
    const ready = await waitForLog(paths, READY_NEEDLE, SPAWN_TIMEOUT_MS, 5);
    const elapsed = performance.now() - started;
    if (!ready) {
      throw new Error(
        `${label} 在 ${SPAWN_TIMEOUT_MS}ms 内日志未出现「${READY_NEEDLE}」（${proc.output()}）`,
      );
    }
    await stopProcess(proc, 5000);
    const log = readLog(paths);
    if (hasErrorLine(log)) throw new Error(`${label} 日志出现 [ERROR] 级行`);
    const crashes = crashLogs(paths);
    if (crashes.length > 0) throw new Error(`${label} 产生崩溃日志：${crashes.join(', ')}`);
    return round1(elapsed);
  } finally {
    if (proc && proc.child.exitCode === null) proc.child.kill('SIGKILL');
    cleanup(paths);
  }
}

async function main() {
  const { json, samples: sampleCount } = parseArgs(process.argv.slice(2));
  const budgetMs = readPerfBudgets().coldStartMs;
  const binary = findReleaseBinary();
  assertNoRunningInstance();
  const samples = [];
  for (let index = 0; index < sampleCount; index += 1) {
    samples.push(await measureSample(binary, `第 ${index + 1} 次启动`));
  }
  const medianMs = round1(medianOf(samples));
  const metric = {
    name: 'launch',
    samples,
    medianMs,
    maxMs: round1(Math.max(...samples)),
    budgetMs,
    verdict: medianMs <= budgetMs ? 'pass' : 'over',
  };
  if (json) {
    process.stdout.write(`${JSON.stringify(metric, null, 2)}\n`);
  } else {
    process.stdout.write(
      `perf:launch samples=[${samples.map((value) => value.toFixed(1)).join(', ')}] ` +
        `median=${metric.medianMs}ms max=${metric.maxMs}ms budget=${budgetMs}ms ` +
        `verdict=${metric.verdict.toUpperCase()}\n`,
    );
  }
  process.exitCode = metric.verdict === 'pass' ? 0 : 1;
}

main().catch((error) => {
  process.stderr.write(`perf:launch: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 2;
});
