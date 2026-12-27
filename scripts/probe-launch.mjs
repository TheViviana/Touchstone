#!/usr/bin/env node
/**
 * 真实二进制启动探针（ADR 0062）：不引测试框架，纯 Node 子进程 + 临时目录隔离。
 *
 * 覆盖 S1 正常冷启动、S2 配置损坏、S3 工作区只读、S4 单实例。
 * 绝不使用用户真实工作区 / 配置 / 日志目录；启动前校验隔离路径，违反直接退出码 2。
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasErrorLevelLine } from './probe-log-check.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BINARIES = [
  join(repoRoot, 'src-tauri/target/debug/touchstone'),
  join(repoRoot, 'src-tauri/target/debug/bundle/macos/Touchstone.app/Contents/MacOS/touchstone'),
];
const LOG_NEEDLE = '砚启动 v';
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function findBinary() {
  for (const candidate of BINARIES) {
    if (existsSync(candidate)) return candidate;
  }
  process.stderr.write(
    `probe: 未找到已构建的真实二进制，请先运行 pnpm probe:launch:build\n已探测：${BINARIES.join(', ')}\n`,
  );
  process.exit(2);
}

function assertIsolated(paths) {
  const allowedRoots = [tmpdir(), '/tmp'].map((root) => resolve(root));
  for (const [label, dir] of Object.entries(paths)) {
    if (label === 'root') continue;
    const target = resolve(dir);
    const underTmp = allowedRoots.some((root) => target.startsWith(root));
    if (!underTmp || !target.includes('touchstone-probe-')) {
      process.stderr.write(`probe: 拒绝运行：${label} 未指向 mkdtemp 临时目录（${target}）\n`);
      process.exit(2);
    }
  }
}

function makeIsolation(label) {
  const root = mkdtempSync(join(tmpdir(), `touchstone-probe-${label}-`));
  const paths = {
    root,
    workspace: join(root, 'workspace'),
    config: join(root, 'config'),
    logs: join(root, 'logs'),
    appData: join(root, 'appdata'),
  };
  assertIsolated(paths);
  for (const key of ['workspace', 'config', 'logs', 'appData']) {
    mkdirSync(paths[key], { recursive: true });
  }
  return paths;
}

function startApp(binary, paths, options = {}) {
  const env = {
    ...process.env,
    TOUCHSTONE_CONFIG_DIR: paths.config,
    TOUCHSTONE_LOG_DIR: paths.logs,
    TOUCHSTONE_APP_DATA_DIR: paths.appData,
  };
  delete env.TOUCHSTONE_WORKSPACE;
  if (options.workspaceEnv !== false) {
    env.TOUCHSTONE_WORKSPACE = paths.workspace;
  }
  const child = spawn(binary, [], {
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

function waitForExit(child, timeoutMs) {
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

function readLog(paths) {
  try {
    return readFileSync(join(paths.logs, 'touchstone.log'), 'utf8');
  } catch {
    return '';
  }
}

function crashLogs(paths) {
  try {
    return readdirSync(paths.logs).filter(
      (name) => name.startsWith('crash-') && name.endsWith('.log'),
    );
  } catch {
    return [];
  }
}

async function waitForLog(paths, needle, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (readLog(paths).includes(needle)) return true;
    await sleep(100);
  }
  return readLog(paths).includes(needle);
}

async function stopProcess(proc, timeoutMs = 5000) {
  proc.child.kill('SIGTERM');
  const exit = await waitForExit(proc.child, timeoutMs);
  if (exit.timedOut) {
    proc.child.kill('SIGKILL');
    throw new Error(`SIGTERM 后 ${timeoutMs}ms 内未退出（${proc.output()}）`);
  }
  return exit;
}

function cleanup(paths) {
  rmSync(paths.root, { recursive: true, force: true });
}

async function scenarioS1(binary) {
  const paths = makeIsolation('s1');
  const proc = startApp(binary, paths);
  try {
    const started = await waitForLog(paths, LOG_NEEDLE, 15_000);
    if (!started) {
      throw new Error(`15 秒内日志未出现「${LOG_NEEDLE}」（${proc.output()}）`);
    }
    const touchstone = join(paths.workspace, '.touchstone');
    if (!existsSync(join(touchstone, 'state.db'))) {
      throw new Error('启动后缺少 workspace/.touchstone/state.db');
    }
    for (const dir of ['trash', 'tmp', 'backups']) {
      const full = join(touchstone, dir);
      if (!existsSync(full) || !lstatSync(full).isDirectory()) {
        throw new Error(`启动后缺少布局目录 .touchstone/${dir}`);
      }
    }
    if (!(await waitForLog(paths, 'IPC 就绪：config_load', 10_000))) {
      throw new Error(
        `日志缺少真实 IPC 往返记录「IPC 就绪：config_load」：${readLog(paths).slice(-300)}`,
      );
    }
    if (!(await waitForLog(paths, '启动对账 一致', 10_000))) {
      throw new Error(`日志缺少「启动对账 一致」：${readLog(paths).slice(-300)}`);
    }
    await stopProcess(proc, 5000);
    const log = readLog(paths);
    if (log.split('\n').some(hasErrorLevelLine)) {
      throw new Error('正常冷启动日志中不得出现 [ERROR] 级行');
    }
    const crashes = crashLogs(paths);
    if (crashes.length > 0) {
      throw new Error(`正常退出不应产生崩溃日志：${crashes.join(', ')}`);
    }
    return '正常冷启动、布局齐全、IPC 往返与启动对账一致、无 ERROR 行、SIGTERM 退出且无崩溃日志';
  } finally {
    if (proc.child.exitCode === null) proc.child.kill('SIGKILL');
    cleanup(paths);
  }
}

async function scenarioS2(binary) {
  const paths = makeIsolation('s2');
  const configFile = join(paths.config, 'config.toml');
  const broken = 'broken = [\n';
  writeFileSync(configFile, broken);
  const proc = startApp(binary, paths);
  try {
    const exit = await waitForExit(proc.child, 10_000);
    if (exit.timedOut) {
      throw new Error(`配置损坏时 10 秒内未退出（${proc.output()}）`);
    }
    if (exit.code === 0 || exit.code === null) {
      throw new Error(`配置损坏应非 0 退出，实际 code=${exit.code} signal=${exit.signal}`);
    }
    const log = readLog(paths);
    if (!log.includes('启动初始化失败')) {
      throw new Error(`日志缺少「启动初始化失败」：${log.slice(0, 300)}`);
    }
    if (!log.includes('CONFIG_INVALID')) {
      throw new Error(`日志缺少 CONFIG_INVALID：${log.slice(0, 300)}`);
    }
    if (readFileSync(configFile, 'utf8') !== broken) {
      throw new Error('配置损坏时不应改写 config.toml');
    }
    return 'CONFIG_INVALID 明确报错、非 0 退出且未改写配置';
  } finally {
    if (proc.child.exitCode === null) proc.child.kill('SIGKILL');
    cleanup(paths);
  }
}

async function scenarioS3(binary) {
  const paths = makeIsolation('s3');
  chmodSync(paths.workspace, 0o500);
  const proc = startApp(binary, paths);
  try {
    const exit = await waitForExit(proc.child, 10_000);
    if (exit.timedOut) {
      throw new Error(`只读工作区时 10 秒内未退出（${proc.output()}）`);
    }
    if (exit.code === 0 || exit.code === null) {
      throw new Error(`只读工作区应非 0 退出，实际 code=${exit.code} signal=${exit.signal}`);
    }
    const log = readLog(paths);
    if (!log.includes('启动初始化失败')) {
      throw new Error(`日志缺少「启动初始化失败」：${log.slice(0, 300)}`);
    }
    if (!/(WORKSPACE_INVALID|FILE_READ_ONLY|DISK_FULL|IO_)/.test(log)) {
      throw new Error(`日志缺少可读错误码：${log.slice(0, 300)}`);
    }
    const crashes = crashLogs(paths);
    if (crashes.length > 0 || log.includes('panicked at')) {
      throw new Error(`只读工作区不得 panic 或产生崩溃日志（crash=${crashes.join(',')}）`);
    }
    return '只读工作区给出可读错误码、非 0 退出、无 panic/crash';
  } finally {
    if (proc.child.exitCode === null) proc.child.kill('SIGKILL');
    chmodSync(paths.workspace, 0o700);
    cleanup(paths);
  }
}

async function scenarioS4(binary) {
  const paths = makeIsolation('s4');
  const first = startApp(binary, paths);
  let second = null;
  try {
    const started = await waitForLog(paths, LOG_NEEDLE, 15_000);
    if (!started) {
      throw new Error(`第一个实例 15 秒内未启动（${first.output()}）`);
    }
    second = startApp(binary, paths);
    const secondExit = await waitForExit(second.child, 3000);
    if (secondExit.timedOut) {
      throw new Error('第二个实例 3 秒内未退出');
    }
    if (secondExit.code !== 0) {
      throw new Error(
        `第二个实例应退出码 0，实际 code=${secondExit.code} signal=${secondExit.signal}（${second.output()}）`,
      );
    }
    await sleep(200);
    const count = readLog(paths).split(LOG_NEEDLE).length - 1;
    if (count !== 1) {
      throw new Error(`日志中「${LOG_NEEDLE}」应出现 1 次，实际 ${count} 次`);
    }
    await stopProcess(first, 5000);
    const crashes = crashLogs(paths);
    if (crashes.length > 0) {
      throw new Error(`单实例退出后出现崩溃日志：${crashes.join(', ')}`);
    }
    return '双实例只启动一次、第二个退出码 0、启动日志仅 1 条';
  } finally {
    if (second && second.child.exitCode === null) second.child.kill('SIGKILL');
    if (first.child.exitCode === null) first.child.kill('SIGKILL');
    cleanup(paths);
  }
}

async function scenarioS5(binary) {
  const paths = makeIsolation('s5');
  const first = startApp(binary, paths);
  try {
    const started = await waitForLog(paths, LOG_NEEDLE, 15_000);
    if (!started) {
      throw new Error(`首次启动 15 秒内未就绪（${first.output()}）`);
    }
    await waitForLog(paths, '启动对账 一致', 10_000);
    await stopProcess(first, 5000);
  } finally {
    if (first.child.exitCode === null) first.child.kill('SIGKILL');
  }
  const configFile = join(paths.config, 'config.toml');
  if (!existsSync(configFile)) {
    cleanup(paths);
    throw new Error('首次启动未生成 config.toml');
  }
  const configText = readFileSync(configFile, 'utf8');
  if (!configText.includes(paths.workspace)) {
    cleanup(paths);
    throw new Error(`config.toml 未记录临时工作区路径：${configText.slice(0, 200)}`);
  }
  try {
    const moved = `${paths.workspace}-moved`;
    const logBefore = readLog(paths).length;
    const { renameSync } = await import('node:fs');
    renameSync(paths.workspace, moved);
    const second = startApp(binary, paths, { workspaceEnv: false });
    try {
      const exit = await waitForExit(second.child, 10_000);
      if (exit.timedOut) {
        throw new Error(`工作区被移走后 10 秒内未退出（${second.output()}）`);
      }
      if (exit.code === 0 || exit.code === null) {
        throw new Error(`工作区被移走应非 0 退出，实际 code=${exit.code} signal=${exit.signal}`);
      }
      const newLog = readLog(paths).slice(logBefore);
      if (!newLog.includes('WORKSPACE_INVALID')) {
        throw new Error(`日志缺少 WORKSPACE_INVALID：${newLog.slice(0, 300)}`);
      }
      if (existsSync(paths.workspace)) {
        throw new Error('工作区被移走后不得自动重建原路径目录');
      }
      if (!existsSync(moved)) {
        throw new Error('被移走的工作区目录不应消失');
      }
      return '配置指向的工作区被移走后报 WORKSPACE_INVALID、非 0 退出且不重建原路径';
    } finally {
      if (second.child.exitCode === null) second.child.kill('SIGKILL');
    }
  } finally {
    cleanup(paths);
  }
}

function activeInstancePid() {
  if (process.platform !== 'darwin' || !existsSync('/tmp/com_touchstone_app_si.sock')) {
    return null;
  }
  const result = spawnSync('lsof', ['-t', '/tmp/com_touchstone_app_si.sock'], {
    encoding: 'utf8',
  });
  const pid = result.status === 0 ? result.stdout.trim().split(/\s+/)[0] : '';
  return pid || null;
}

const runningPid = activeInstancePid();
if (runningPid) {
  process.stderr.write(
    `probe: 检测到已有 Touchstone 实例在运行（pid=${runningPid}），单实例锁会阻止探针；请先退出正在运行的应用再执行\n`,
  );
  process.exit(2);
}

const binary = findBinary();
const scenarios = [
  ['S1 正常冷启动', scenarioS1],
  ['S2 配置损坏', scenarioS2],
  ['S3 工作区只读', scenarioS3],
  ['S4 双实例', scenarioS4],
  ['S5 工作区被移走', scenarioS5],
];
const results = [];
for (const [name, scenario] of scenarios) {
  try {
    const detail = await scenario(binary);
    results.push([name, true, detail]);
    process.stdout.write(`PASS ${name}：${detail}\n`);
  } catch (error) {
    results.push([name, false, error.message]);
    process.stdout.write(`FAIL ${name}：${error.message}\n`);
  }
}

const failed = results.filter(([, ok]) => !ok).length;
process.stdout.write(`\n探针结果：${results.length - failed}/${results.length} PASS\n`);
process.exitCode = failed === 0 ? 0 : 1;
