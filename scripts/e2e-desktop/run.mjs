#!/usr/bin/env node
/**
 * Linux 桌面真实二进制 E2E（ADR 0064 方案 A）：
 * tauri-driver + W3C WebDriver 驱动 debug 二进制，本地确定性 mock 模型服务，
 * 临时工作区/配置/日志隔离；覆盖 ① 导入→审核保存 ② 发布→检索命中→撤回 ③ 重启后数据仍在。
 * 不依赖真实模型、外网或生产目录；仅 workflow_dispatch 手动触发实跑。
 */
import { spawn } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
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
import { MOCK_EMBED_MODEL, MOCK_MODEL, MOCK_PORT, startMockServer } from './mock-server.mjs';
import { createSession, waitForDriver } from './webdriver.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const driverBaseUrl = 'http://127.0.0.1:4444';
const artifactsDir = resolve(repoRoot, 'reports/e2e-desktop');
const binary = process.env.TOUCHSTONE_BINARY || join(repoRoot, 'src-tauri/target/debug/touchstone');
const driverBin = process.env.TAURI_DRIVER_BIN || 'tauri-driver';
const NOTE_NAME = '桌面端验收.md';
const NOTE_TITLE = '桌面端验收';
const NOTE_BODY = '# 桌面端验收\n\n## 备份\n\n每周做一次全量备份，增量每日一次。\n';

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const logLines = [];
function log(message) {
  const line = `[e2e-desktop ${new Date().toISOString()}] ${message}`;
  logLines.push(line);
  process.stdout.write(`${line}\n`);
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function tomlString(value) {
  return JSON.stringify(value);
}

function makeEnvironment() {
  const base = mkdtempSync(join(tmpdir(), 'touchstone-e2e-desktop-'));
  const workspace = join(base, 'workspace');
  const configDir = join(base, 'config');
  const logDir = join(base, 'logs');
  const sourceDir = join(base, 'source');
  for (const dir of [workspace, configDir, logDir, sourceDir]) mkdirSync(dir, { recursive: true });
  const sourcePath = join(sourceDir, NOTE_NAME);
  writeFileSync(sourcePath, NOTE_BODY, 'utf8');
  writeFileSync(
    join(configDir, 'config.toml'),
    [
      `workspace = ${tomlString(workspace)}`,
      `rag_url = ${tomlString(`http://127.0.0.1:${MOCK_PORT}`)}`,
      `llm_url = ${tomlString(`http://127.0.0.1:${MOCK_PORT}`)}`,
      `anythingllm_url = ${tomlString(`http://127.0.0.1:${MOCK_PORT}`)}`,
      'rag_workspace = "default"',
      `llm_model = ${tomlString(MOCK_MODEL)}`,
      `rag_embed_model = ${tomlString(MOCK_EMBED_MODEL)}`,
      'rag_engine = "builtin"',
      'pdf_engine = "builtin"',
      'rag_rerank = false',
      'rag_contextual = "off"',
      'rag_self_check = "off"',
      'rag_min_score = 0.0',
      '',
    ].join('\n'),
    'utf8',
  );
  writeFileSync(
    join(configDir, 'secrets.json'),
    JSON.stringify({ omlx_api_key: 'e2e-mock-key' }),
    'utf8',
  );
  return { base, workspace, configDir, logDir, sourceDir, sourcePath };
}

function startDriver(envPaths) {
  const env = { ...process.env };
  delete env.TOUCHSTONE_RAG_URL;
  delete env.TOUCHSTONE_LLM_URL;
  delete env.TOUCHSTONE_ANYTHINGLLM_URL;
  Object.assign(env, {
    TOUCHSTONE_WORKSPACE: envPaths.workspace,
    TOUCHSTONE_CONFIG_DIR: envPaths.configDir,
    TOUCHSTONE_LOG_DIR: envPaths.logDir,
    WEBKIT_DISABLE_COMPOSITING_MODE: '1',
    WEBKIT_DISABLE_DMABUF_RENDERER: '1',
    GDK_BACKEND: 'x11',
  });
  const child = spawn(driverBin, ['--port', '4444'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.on('error', (error) => {
    output += `\nspawn error: ${error}\n`;
  });
  return {
    child,
    output: () => output,
    stop: async () => {
      if (child.exitCode === null) {
        child.kill('SIGTERM');
        await sleep(500);
        if (child.exitCode === null) child.kill('SIGKILL');
      }
    },
  };
}

async function waitForAppReady(driver) {
  await driver.waitForElement('workspace-view', 45_000);
  await driver.waitForElement('import-dropzone', 20_000);
}

async function dropMarkdown(driver, envPaths) {
  const result = await driver.executeAsync(
    `const done = arguments[arguments.length - 1];
     try {
       const path = arguments[0];
       const name = arguments[1];
       const body = arguments[2];
       const zone = document.querySelector('[data-testid="import-dropzone"]');
       if (!zone) throw new Error('找不到导入拖放区');
       const data = new DataTransfer();
       const file = new File([body], name, { type: 'text/markdown' });
       Object.defineProperty(file, 'path', { value: path });
       data.items.add(file);
       zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
       done({ ok: true });
     } catch (error) {
       done({ ok: false, error: String(error) });
     }`,
    [envPaths.sourcePath, NOTE_NAME, NOTE_BODY],
  );
  assert(result?.ok === true, `合成拖入失败：${result?.error ?? JSON.stringify(result)}`);
}

async function flowImportAndReview(driver, envPaths) {
  log('链路 ①：启动 → 导入 Markdown → 进入审核保存');
  await waitForAppReady(driver);
  await dropMarkdown(driver, envPaths);
  const staging = await driver.waitForText('staging-title', NOTE_TITLE, 30_000);
  log(`待审核条目出现：${staging.replace(/\s+/g, ' ').slice(0, 80)}`);
  await driver.waitForEnabled('enter-review', 20_000);
  await driver.click('enter-review');
  const rowText = await driver.waitForText('note-row', NOTE_TITLE, 20_000);
  assert(rowText.includes(NOTE_TITLE), `审核保存后笔记行缺少标题：${rowText}`);
  await driver.click('note-row');
  await driver.waitForElement('publish-panel', 15_000);
  await driver.waitForElement('note-row', 10_000);
  log('链路 ① 通过：笔记已进入审核并出现在工作台');
}

async function flowPublishSearchWithdraw(driver) {
  log('链路 ②：发布 → 检索命中 → 撤回');
  await driver.waitForEnabled('publish-action', 20_000);
  await driver.click('publish-action');
  const published = await driver.waitForText('publish-success', '发布成功', 90_000);
  assert(published.includes('文档命中 /docs'), `发布成功文案缺少文档命中：${published}`);
  await driver.waitForText('publish-status', '已发布', 15_000);
  log(`发布成功：${published.replace(/\s+/g, ' ').slice(0, 120)}`);

  await driver.click('nav-knowledge');
  await driver.waitForElement('knowledge-view', 15_000);
  await driver.fill('knowledge-search-input', '备份');
  await driver.waitForEnabled('knowledge-search-submit', 10_000);
  await driver.click('knowledge-search-submit');
  await driver.waitForElement('knowledge-hit', 30_000);
  const hitText = await driver.textOf('knowledge-hit');
  assert(hitText.includes('备份'), `检索命中文本缺少查询词：${hitText}`);
  log(`检索命中：${hitText.replace(/\s+/g, ' ').slice(0, 100)}`);

  await driver.click('nav-workspace');
  await driver.waitForElement('workspace-view', 15_000);
  await driver.click('note-row');
  await driver.waitForElement('publish-panel', 15_000);
  await driver.waitForEnabled('withdraw-action', 20_000);
  await driver.click('withdraw-action');
  const withdrawn = await driver.waitForText('publish-success', '撤回成功', 90_000);
  assert(withdrawn.includes('已确认移出 /docs'), `撤回成功文案缺少移出确认：${withdrawn}`);
  await driver.waitForText('publish-status', '已撤回', 15_000);
  log(`撤回成功：${withdrawn.replace(/\s+/g, ' ').slice(0, 120)}`);
}

async function flowRestartPersistence(baseUrl, envPaths) {
  log('链路 ③：关闭应用后重启，验证笔记与发布状态仍在');
  const libraryDir = join(envPaths.workspace, 'library');
  assert(existsSync(libraryDir), '重启前缺少 workspace/library 目录');
  const noteFiles = readdirSync(libraryDir).filter((name) => name.endsWith('.md'));
  assert(noteFiles.length > 0, '重启前 workspace/library 没有已保存笔记文件');
  const persisted = readFileSync(join(libraryDir, noteFiles[0]), 'utf8');
  assert(persisted.includes('全量备份'), '磁盘上的笔记文件缺少导入正文');

  const driver = await createSession(baseUrl, binary, 120_000);
  try {
    await waitForAppReady(driver);
    const rowText = await driver.waitForText('note-row', NOTE_TITLE, 20_000);
    assert(rowText.includes(NOTE_TITLE), `重启后笔记行缺少标题：${rowText}`);
    await driver.click('note-row');
    await driver.waitForElement('publish-panel', 15_000);
    const status = await driver.waitForText('publish-status', '已撤回', 20_000);
    assert(status.includes('已撤回'), `重启后发布状态未保留：${status}`);
    log(`重启后状态：${status.replace(/\s+/g, ' ').slice(0, 100)}`);
  } finally {
    await driver.close();
  }
  log('链路 ③ 通过：重启后笔记与发布记录仍在');
}

function collectArtifacts(envPaths, driverProcess, failure) {
  mkdirSync(artifactsDir, { recursive: true });
  for (const name of ['touchstone.log', 'crash.log']) {
    const source = join(envPaths.logDir, name);
    if (existsSync(source)) copyFileSync(source, join(artifactsDir, name));
  }
  writeFileSync(join(artifactsDir, 'tauri-driver.log'), driverProcess.output(), 'utf8');
  writeFileSync(join(artifactsDir, 'run.log'), `${logLines.join('\n')}\n`, 'utf8');
  writeFileSync(
    join(artifactsDir, 'summary.json'),
    JSON.stringify(
      { ok: !failure, failure: failure ? String(failure) : null, workspace: envPaths.workspace },
      null,
      2,
    ),
    'utf8',
  );
}

const OVERALL_TIMEOUT_MS = Number(process.env.TOUCHSTONE_E2E_TIMEOUT_MS || 8 * 60_000);

async function main() {
  if (!existsSync(binary)) {
    throw new Error(
      `找不到桌面 debug 二进制：${binary}；请先执行 pnpm tauri build --debug --no-bundle`,
    );
  }
  // 看门狗：任何一步（驱动、应用、mock 关闭）卡死都强制失败退出，不让 CI 步无限挂起。
  const watchdog = setTimeout(() => {
    log(`整体超时（${OVERALL_TIMEOUT_MS}ms），强制失败退出`);
    process.exit(1);
  }, OVERALL_TIMEOUT_MS);
  try {
    await runFlows();
  } finally {
    clearTimeout(watchdog);
  }
  log('桌面 E2E 三条链路全部通过');
}

async function runFlows() {
  mkdirSync(artifactsDir, { recursive: true });
  const envPaths = makeEnvironment();
  const mock = await startMockServer();
  const driverProcess = startDriver(envPaths);
  let firstSession;
  let failure;
  try {
    await waitForDriver(driverBaseUrl, 20_000);
    firstSession = await createSession(driverBaseUrl, binary, 120_000);
    await flowImportAndReview(firstSession, envPaths);
    await flowPublishSearchWithdraw(firstSession);
    await firstSession.close();
    firstSession = undefined;
    await sleep(1_500);
    await flowRestartPersistence(driverBaseUrl, envPaths);
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    if (firstSession) {
      try {
        const shot = await firstSession.screenshot();
        if (shot) writeFileSync(join(artifactsDir, 'failure.png'), shot);
      } catch {
        // 失败截图尽力而为。
      }
      await firstSession.close();
    }
    collectArtifacts(envPaths, driverProcess, failure);
    await driverProcess.stop();
    await mock.close();
    if (process.env.TOUCHSTONE_E2E_KEEP_TMP !== '1') {
      rmSync(envPaths.base, { recursive: true, force: true });
    } else {
      log(`保留临时目录：${envPaths.base}`);
    }
  }
}

main().catch((error) => {
  process.stderr.write(
    `e2e-desktop 失败：${error instanceof Error ? error.stack : String(error)}\n`,
  );
  process.exitCode = 1;
  // 失败收尾若仍残留未释放句柄（socket/子进程），2 秒后强制退出，不让 CI 步挂住。
  setTimeout(() => process.exit(1), 2_000).unref();
});
