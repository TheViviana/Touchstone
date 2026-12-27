#!/usr/bin/env node
/**
 * Linux 桌面真实二进制 E2E（ADR 0064 / ADR 0069）：
 * tauri-driver + W3C WebDriver 驱动 debug 二进制，6 个会话 / 20 条断言（RB-01～RB-20），
 * 本地确定性 mock 模型服务，临时工作区/配置/日志隔离。
 * `--list` 只打印清单，不启动驱动、mock 或应用。
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASSERTIONS,
  ASSERTIONS_TOTAL,
  CI_DESKTOP_TIMEOUT_MINUTES,
  OVERALL_TIMEOUT_DEFAULT_MS,
  SESSION_COUNT,
  SESSIONS,
  formatList,
} from './assertions.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const driverBaseUrl = 'http://127.0.0.1:4444';
const artifactsDir = resolve(repoRoot, 'reports/e2e-desktop');
const binary = process.env.TOUCHSTONE_BINARY || join(repoRoot, 'src-tauri/target/debug/touchstone');
const driverBin = process.env.TAURI_DRIVER_BIN || 'tauri-driver';
const overallTimeoutMs = Number(
  process.env.TOUCHSTONE_E2E_TIMEOUT_MS || OVERALL_TIMEOUT_DEFAULT_MS,
);

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const logLines = [];
function log(message) {
  logLines.push(message);
  process.stdout.write(`${message}\n`);
}
function info(message) {
  log(`[e2e-desktop ${new Date().toISOString()}] ${message}`);
}

const results = new Map(
  ASSERTIONS.map((item) => [
    item.id,
    { id: item.id, session: item.session, ok: false, failure: '未执行' },
  ]),
);

function makeContext(sessionId) {
  return {
    async check(id, fn) {
      const definition = ASSERTIONS.find((item) => item.id === id);
      if (!definition || definition.session !== sessionId) {
        throw new Error(`断言 ${id} 不属于会话 ${sessionId}`);
      }
      try {
        await fn();
        results.set(id, { id, session: sessionId, ok: true, failure: null });
        log(`PASS ${id}`);
      } catch (error) {
        const failure = error instanceof Error ? error.message : String(error);
        results.set(id, { id, session: sessionId, ok: false, failure });
        log(`FAIL ${id}: ${failure}`);
        throw error;
      }
    },
  };
}

const assertionList = () =>
  ASSERTIONS.map(
    (item) =>
      results.get(item.id) ?? { id: item.id, session: item.session, ok: false, failure: '未执行' },
  );
const passedCount = () => assertionList().filter((item) => item.ok).length;

function writeSummary(failure) {
  const assertions = assertionList();
  const passed = assertions.filter((item) => item.ok).length;
  const summary = {
    ok: failure === null && passed === ASSERTIONS_TOTAL,
    failure: failure ? (failure instanceof Error ? failure.message : String(failure)) : null,
    sessions: SESSION_COUNT,
    assertionsTotal: ASSERTIONS_TOTAL,
    assertionsPassed: passed,
    assertions,
  };
  mkdirSync(artifactsDir, { recursive: true });
  writeFileSync(
    join(artifactsDir, 'summary.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
    'utf8',
  );
  return summary;
}

function copyEnvironmentLogs(envPaths, prefix) {
  if (!envPaths || !existsSync(envPaths.logDir)) return;
  for (const name of readdirSync(envPaths.logDir)) {
    if (!name.endsWith('.log')) continue;
    copyFileSync(join(envPaths.logDir, name), join(artifactsDir, `${prefix}-${name}`));
  }
}

function collectArtifacts(primary, legacy, drivers, failure) {
  mkdirSync(artifactsDir, { recursive: true });
  copyEnvironmentLogs(primary, 'primary');
  copyEnvironmentLogs(legacy, 'legacy');
  if (drivers.primary) {
    writeFileSync(join(artifactsDir, 'tauri-driver-primary.log'), drivers.primary.output(), 'utf8');
  }
  if (drivers.legacy) {
    writeFileSync(join(artifactsDir, 'tauri-driver-legacy.log'), drivers.legacy.output(), 'utf8');
  }
  writeSummary(failure);
  writeFileSync(join(artifactsDir, 'run.log'), `${logLines.join('\n')}\n`, 'utf8');
}

async function runSession({ id, baseUrl, envPaths, otherEnv, flows, createSession }) {
  const driver = await createSession(baseUrl, binary, 120_000);
  let failed = false;
  try {
    const ctx = makeContext(id);
    if (id === 6) {
      await flows.runSession6(driver, envPaths, ctx, otherEnv);
    } else {
      await flows[`runSession${id}`](driver, envPaths, ctx);
    }
  } catch (error) {
    failed = true;
    try {
      const shot = await driver.screenshot();
      if (shot) {
        writeFileSync(join(artifactsDir, `session-${id}-failure.png`), shot);
        info(`已保存会话 ${id} 失败截图`);
      }
    } catch {
      // 失败截图尽力而为。
    }
    throw error;
  } finally {
    await driver.close();
    if (!failed) await sleep(1_500);
  }
}

async function runFlows() {
  const [environment, flows, mockModule, webdriver] = await Promise.all([
    import('./environment.mjs'),
    import('./flows.mjs'),
    import('./mock-server.mjs'),
    import('./webdriver.mjs'),
  ]);
  const { makeEnvironment, startDriver } = environment;
  const { startMockServer } = mockModule;
  const { waitForDriver, createSession } = webdriver;
  rmSync(artifactsDir, { recursive: true, force: true });
  mkdirSync(artifactsDir, { recursive: true });
  const primary = makeEnvironment('primary');
  const legacy = makeEnvironment('legacy');
  const mock = await startMockServer();
  const drivers = { primary: undefined, legacy: undefined };
  let failure = null;
  try {
    drivers.primary = startDriver({ driverBin, envPaths: primary });
    await waitForDriver(driverBaseUrl, 20_000);
    for (const id of [1, 2, 3, 4]) {
      info(`开始 Session ${id}（${SESSIONS.find((item) => item.id === id)?.title}）`);
      await runSession({
        id,
        baseUrl: driverBaseUrl,
        envPaths: primary,
        otherEnv: legacy,
        flows,
        createSession,
      });
    }
    await drivers.primary.stop();
    drivers.primary = undefined;

    drivers.legacy = startDriver({ driverBin, envPaths: legacy });
    await waitForDriver(driverBaseUrl, 20_000);
    for (const id of [5, 6]) {
      info(`开始 Session ${id}（${SESSIONS.find((item) => item.id === id)?.title}）`);
      await runSession({
        id,
        baseUrl: driverBaseUrl,
        envPaths: legacy,
        otherEnv: primary,
        flows,
        createSession,
      });
    }
    const passed = passedCount();
    if (passed !== ASSERTIONS_TOTAL) {
      throw new Error(`断言通过数不足：${passed}/${ASSERTIONS_TOTAL}`);
    }
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    collectArtifacts(primary, legacy, drivers, failure);
    if (drivers.primary) await drivers.primary.stop();
    if (drivers.legacy) await drivers.legacy.stop();
    await mock.close();
    if (process.env.TOUCHSTONE_E2E_KEEP_TMP !== '1') {
      rmSync(primary.base, { recursive: true, force: true });
      rmSync(legacy.base, { recursive: true, force: true });
    } else {
      info(`保留临时目录：${primary.base} / ${legacy.base}`);
    }
  }
}

async function main() {
  if (process.argv.includes('--list')) {
    process.stdout.write(`${formatList()}\n`);
    return;
  }
  if (!existsSync(binary)) {
    throw new Error(
      `找不到桌面 debug 二进制：${binary}；请先执行 pnpm tauri build --debug --no-bundle`,
    );
  }
  // 看门狗：驱动、应用或 mock 任一环节卡死都强制失败退出，避免 CI 步无限挂起。
  const watchdog = setTimeout(() => {
    info(
      `整体超时（${overallTimeoutMs}ms），强制失败退出（CI job 上限 ${CI_DESKTOP_TIMEOUT_MINUTES} 分钟）`,
    );
    process.exit(1);
  }, overallTimeoutMs);
  try {
    await runFlows();
  } finally {
    clearTimeout(watchdog);
  }
  info(`桌面 E2E ${SESSION_COUNT} 个会话 / ${ASSERTIONS_TOTAL} 项断言全部通过`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    const message = error instanceof Error ? error.stack || error.message : String(error);
    process.stderr.write(`e2e-desktop 失败：${message}\n`);
    process.exitCode = 1;
    // 失败收尾若仍残留未释放句柄（socket/子进程），2 秒后强制退出，不让 CI 步挂住。
    setTimeout(() => process.exit(1), 2_000).unref();
  });
}
