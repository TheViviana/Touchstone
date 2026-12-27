/** 性能实测共享启动夹具（ADR 0066）：隔离临时目录、真实二进制日志轮询与收尾。 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasErrorLevelLine } from '../probe-log-check.mjs';

export const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

export const RELEASE_BINARIES = [
  join(repoRoot, 'src-tauri/target/release/bundle/macos/Touchstone.app/Contents/MacOS/touchstone'),
  join(repoRoot, 'src-tauri/target/release/touchstone'),
];

export function findReleaseBinary() {
  for (const candidate of RELEASE_BINARIES) {
    if (existsSync(candidate)) return candidate;
  }
  const shown = RELEASE_BINARIES.map((candidate) => candidate.slice(repoRoot.length + 1)).join(
    ', ',
  );
  throw new Error(`未找到 release 二进制（已探测 ${shown}）；请先运行 pnpm tauri build`);
}

export function readQualityGates() {
  return JSON.parse(readFileSync(join(repoRoot, 'config/quality-gates.json'), 'utf8'));
}

export function readPerfBudgets() {
  const perf = readQualityGates().perf;
  if (!perf) throw new Error('config/quality-gates.json 缺少 perf 预算段');
  return perf;
}

export function assertIsolated(paths) {
  const allowedRoots = [tmpdir(), '/tmp'].map((root) => resolve(root));
  for (const [label, dir] of Object.entries(paths)) {
    if (label === 'root') continue;
    const target = resolve(dir);
    const underTmp = allowedRoots.some(
      (root) => target === root || target.startsWith(`${root}${sep}`),
    );
    const prefixed = target.includes('touchstone-probe-') || target.includes('touchstone-perf-');
    if (!underTmp || !prefixed) {
      throw new Error(`拒绝运行：${label} 未指向 mkdtemp 临时目录（${target}）`);
    }
  }
}

export function makeIsolation(label) {
  const root = mkdtempSync(join(tmpdir(), `touchstone-perf-${label}-`));
  const paths = {
    root,
    workspace: join(root, 'workspace'),
    config: join(root, 'config'),
    logs: join(root, 'logs'),
  };
  assertIsolated(paths);
  for (const key of ['workspace', 'config', 'logs']) {
    mkdirSync(paths[key], { recursive: true });
  }
  return paths;
}

export function activeInstancePid() {
  if (process.platform !== 'darwin' || !existsSync('/tmp/com_touchstone_app_si.sock')) {
    return null;
  }
  const result = spawnSync('lsof', ['-t', '/tmp/com_touchstone_app_si.sock'], {
    encoding: 'utf8',
  });
  const pid = result.status === 0 ? result.stdout.trim().split(/\s+/)[0] : '';
  return pid || null;
}

export function assertNoRunningInstance() {
  const pid = activeInstancePid();
  if (pid) {
    throw new Error(
      `检测到已有 Touchstone 实例在运行（pid=${pid}），单实例锁会阻止性能进程；请先退出正在运行的应用`,
    );
  }
}

export function startApp(binary, paths, extraEnv = {}, args = []) {
  const env = {
    ...process.env,
    TOUCHSTONE_CONFIG_DIR: paths.config,
    TOUCHSTONE_LOG_DIR: paths.logs,
    TOUCHSTONE_WORKSPACE: paths.workspace,
    ...extraEnv,
  };
  for (const key of ['TOUCHSTONE_PERF_INDEX_LOAD']) {
    if (!(key in extraEnv)) delete env[key];
  }
  const child = spawn(binary, args, {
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
  return { child, output: () => `stdout=${stdout.trim()} stderr=${stderr.trim()}` };
}

export function waitForExit(child, timeoutMs) {
  return new Promise((resolvePromise) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(result);
    };
    const timer = setTimeout(() => finish({ timedOut: true, code: null, signal: null }), timeoutMs);
    child.once('exit', (code, signal) => finish({ timedOut: false, code, signal }));
    if (child.exitCode !== null || child.signalCode !== null) {
      finish({ timedOut: false, code: child.exitCode, signal: child.signalCode });
    }
  });
}

export function readLog(paths) {
  try {
    return readFileSync(join(paths.logs, 'touchstone.log'), 'utf8');
  } catch {
    return '';
  }
}

export function crashLogs(paths) {
  try {
    return readdirSync(paths.logs).filter(
      (name) => name.startsWith('crash-') && name.endsWith('.log'),
    );
  } catch {
    return [];
  }
}

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

/** 轮询日志文件（默认 10ms 间隔）直至出现 needle 或超时。 */
export async function waitForLog(paths, needle, timeoutMs, intervalMs = 10) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (readLog(paths).includes(needle)) return true;
    await sleep(intervalMs);
  }
  return readLog(paths).includes(needle);
}

export async function stopProcess(proc, timeoutMs = 5000) {
  if (proc.child.exitCode !== null || proc.child.signalCode !== null) {
    return { timedOut: false, code: proc.child.exitCode, signal: proc.child.signalCode };
  }
  proc.child.kill('SIGTERM');
  const exit = await waitForExit(proc.child, timeoutMs);
  if (exit.timedOut) {
    proc.child.kill('SIGKILL');
    throw new Error(`SIGTERM 后 ${timeoutMs}ms 内未退出（${proc.output()}）`);
  }
  return exit;
}

export function cleanup(paths) {
  if (paths?.root) rmSync(paths.root, { recursive: true, force: true });
}

export function hasErrorLine(text) {
  return text.split('\n').some(hasErrorLevelLine);
}

export function medianOf(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

export function round1(value) {
  return Math.round(value * 10) / 10;
}

export function formatMetricValue(name, metric) {
  if (name === 'retrieval') return `${metric.p95Ms.toFixed(1)}ms`;
  return `${metric.medianMs.toFixed(1)}ms`;
}
