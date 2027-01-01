import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasErrorLevelLine } from '../probe-log-check.mjs';
import { NOTE_BODY, NOTE_NAME, NOTE_TITLE } from './environment.mjs';
import { SESSIONS } from './assertions.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export async function waitVisible(driver, testId, timeoutMs = 15_000) {
  await driver.waitForCondition(
    `const el = document.querySelector('[data-testid="' + arguments[0] + '"]');
     if (!el) return false;
     const style = window.getComputedStyle(el);
     if (el.hidden || style.display === 'none' || style.visibility === 'hidden') return false;
     if (el.getClientRects().length > 0) return true;
     if (style.display === 'contents') {
       return Array.from(el.querySelectorAll('*')).some((child) => {
         const childStyle = window.getComputedStyle(child);
         return (
           childStyle.display !== 'none' &&
           childStyle.visibility !== 'hidden' &&
           child.getClientRects().length > 0
         );
       });
     }
     return false;`,
    [testId],
    timeoutMs,
    `可见 ${testId}`,
  );
}

export async function waitForAppReady(driver) {
  await waitVisible(driver, 'workspace-view', 45_000);
  await waitVisible(driver, 'import-dropzone', 20_000);
}

export async function dropMarkdown(driver, envPaths) {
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

function libraryBodies(workspace) {
  const libraryDir = join(workspace, 'library');
  assert(existsSync(libraryDir), 'workspace/library 目录不存在');
  const files = readdirSync(libraryDir).filter((name) => name.endsWith('.md'));
  assert(files.length > 0, 'workspace/library 下没有 Markdown 笔记');
  return files.map((name) => readFileSync(join(libraryDir, name), 'utf8'));
}

async function importAndSave(driver, envPaths) {
  await dropMarkdown(driver, envPaths);
  await driver.waitForText('staging-title', NOTE_TITLE, 30_000);
  await driver.waitForEnabled('enter-review', 20_000);
  await driver.click('enter-review');
  await driver.waitForText('note-row', NOTE_TITLE, 20_000);
}

const SETTINGS_PAGE_TABS = {
  language: 'general',
  appearance: 'general',
  editor: 'general',
  models: 'ai',
  tasks: 'ai',
  chat: 'ai',
  rag: 'knowledge',
  import: 'knowledge',
  image: 'media',
  speech: 'media',
  prompts: 'assistant',
  skills: 'assistant',
  diagnostics: 'system',
};

async function chooseSettingsDetail(driver, page) {
  const tab = SETTINGS_PAGE_TABS[page];
  if (!tab) throw new Error(`未知设置页：${page}`);
  await waitVisible(driver, `settings-tab-${tab}`, 10_000);
  await driver.click(`settings-tab-${tab}`);
  await waitVisible(driver, `settings-panel-${page}`, 10_000);
}

async function closeSettings(driver) {
  await waitVisible(driver, 'settings-page-effect', 10_000);
  await driver.execute(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`,
  );
  await driver.waitForCondition(
    `return !document.querySelector('[data-testid="settings-dialog"]');`,
    [],
    10_000,
    '设置面板关闭',
  );
}

async function openSettingsPage(driver, page) {
  await waitVisible(driver, 'open-settings', 45_000);
  await driver.click('open-settings');
  await waitVisible(driver, 'settings-dialog', 15_000);
  await waitVisible(driver, 'settings-panel-appearance', 15_000);
  await chooseSettingsDetail(driver, page);
}

async function switchSettingsPage(driver, page) {
  await waitVisible(driver, 'settings-page-effect', 10_000);
  await chooseSettingsDetail(driver, page);
}

export async function runSession1(driver, envPaths, ctx) {
  await ctx.check('RB-01', async () => {
    await waitVisible(driver, 'workspace-view', 45_000);
    await waitVisible(driver, 'import-dropzone', 20_000);
  });
  await ctx.check('RB-02', async () => {
    await dropMarkdown(driver, envPaths);
    await driver.waitForText('staging-title', NOTE_TITLE, 30_000);
    await driver.waitForText('coverage-verdict', '通过', 30_000);
  });
  await ctx.check('RB-03', async () => {
    await driver.waitForEnabled('enter-review', 20_000);
    await driver.click('enter-review');
    await driver.waitForText('note-row', NOTE_TITLE, 20_000);
    const bodies = libraryBodies(envPaths.workspace);
    assert(
      bodies.some((body) => body.includes('全量备份')),
      'workspace/library/*.md 正文未包含「全量备份」',
    );
  });
  await ctx.check('RB-04', async () => {
    await driver.click('note-row');
    await waitVisible(driver, 'publish-panel', 15_000);
  });
}

export async function runSession2(driver, envPaths, ctx) {
  await ctx.check('RB-05', async () => {
    await waitForAppReady(driver);
    await driver.waitForText('note-row', NOTE_TITLE, 20_000);
  });
  await ctx.check('RB-06', async () => {
    await driver.click('note-row');
    await waitVisible(driver, 'publish-panel', 15_000);
    await driver.waitForEnabled('publish-action', 20_000);
    await driver.click('publish-action');
    const published = await driver.waitForText('publish-success', '发布成功', 90_000);
    assert(published.includes('文档命中 /docs'), `发布成功文案缺少文档命中：${published}`);
    await driver.waitForText('publish-status', '已发布', 15_000);
  });
  await ctx.check('RB-07', async () => {
    await driver.click('nav-knowledge');
    await waitVisible(driver, 'knowledge-view', 15_000);
    await driver.fill('knowledge-search-input', '备份');
    await driver.waitForEnabled('knowledge-search-submit', 10_000);
    await driver.click('knowledge-search-submit');
    await driver.waitForElement('knowledge-hit', 30_000);
    const hitText = await driver.textOf('knowledge-hit');
    assert(hitText.includes('备份'), `检索命中文本缺少查询词：${hitText}`);
  });
  await ctx.check('RB-08', async () => {
    await driver.click('nav-workspace');
    await waitVisible(driver, 'workspace-view', 15_000);
    await driver.click('note-row');
    await waitVisible(driver, 'publish-panel', 15_000);
    await driver.waitForText('note-publish', 'RAG 已发布', 15_000);
  });
}

export async function runSession3(driver, _envPaths, ctx) {
  await ctx.check('RB-09', async () => {
    await waitVisible(driver, 'nav-chat', 45_000);
    await driver.click('nav-chat');
    await waitVisible(driver, 'chat-input', 15_000);
    await driver.fill('chat-input', '备份怎么做？');
    await driver.waitForEnabled('chat-send', 10_000);
    await driver.click('chat-send');
    await driver.waitForText('chat-user', '备份怎么做？', 15_000);
    await driver.waitForText('chat-answer', '每周做一次全量备份', 90_000);
  });
  await ctx.check('RB-10', async () => {
    await driver.waitForElement('citation-chip', 60_000);
    await driver.click('citation-chip');
    await waitVisible(driver, 'citation-inspector', 15_000);
    await driver.waitForText('citation-inspector', NOTE_TITLE, 15_000);
  });
  await ctx.check('RB-11', async () => {
    await driver.click('citation-open');
    await waitVisible(driver, 'workspace-view', 15_000);
    await waitVisible(driver, 'publish-panel', 15_000);
    await driver.waitForText('publish-status', '已发布', 15_000);
  });
  await ctx.check('RB-12', async () => {
    await driver.waitForEnabled('withdraw-action', 20_000);
    await driver.click('withdraw-action');
    const withdrawn = await driver.waitForText('publish-success', '撤回成功', 90_000);
    assert(withdrawn.includes('已确认移出 /docs'), `撤回成功文案缺少移出确认：${withdrawn}`);
    await driver.waitForText('publish-status', '已撤回', 15_000);
  });
}

export async function runSession4(driver, envPaths, ctx) {
  await ctx.check('RB-13', async () => {
    await openSettingsPage(driver, 'models');
    await waitVisible(driver, 'settings-panel-models', 15_000);
    const options = await driver.waitForText('model-options-status', 'mock-chat', 30_000);
    assert(options.includes('mock-chat'), `模型发现文案未列出 mock-chat：${options}`);
    await waitVisible(driver, 'llm-key-status', 15_000);
    await driver.waitForText('llm-key-status', '已配置', 15_000);
  });
  await ctx.check('RB-14', async () => {
    await switchSettingsPage(driver, 'rag');
    await waitVisible(driver, 'settings-panel-rag', 15_000);
    await driver.waitForEnabled('rag-test-connection', 15_000);
    await driver.click('rag-test-connection');
    await driver.waitForText('rag-message', '连接成功', 30_000);
  });
  await ctx.check('RB-15', async () => {
    await switchSettingsPage(driver, 'diagnostics');
    await waitVisible(driver, 'diagnostics', 15_000);
    await waitVisible(driver, 'workspace-path', 10_000);
    const pathText = await driver.textOf('workspace-path');
    assert(pathText.includes(envPaths.workspace), `诊断工作区路径不含注入路径：${pathText}`);
    await waitVisible(driver, 'diagnostics-checked-at', 10_000);
  });
  await ctx.check('RB-16', async () => {
    // 前序会话经前端保存 Markdown 未写入 SQLite 派生库（ADR 0061 只读对账、不自动修复），
    // 先通过诊断面板重建派生库，再核对只读完整性报告为干净。
    await driver.waitForEnabled('rebuild-db', 15_000);
    await driver.click('rebuild-db');
    const rebuilt = await driver.waitForText('rebuild-result', '已重建 1 篇笔记', 30_000);
    assert(rebuilt.includes('跳过 0 个文件'), `重建结果未显示跳过 0 个文件：${rebuilt}`);
    await driver.waitForEnabled('check-integrity', 15_000);
    await driver.click('check-integrity');
    await waitVisible(driver, 'integrity-report', 30_000);
    await driver.waitForText('integrity-clean', '未发现不一致', 30_000);
  });
}

async function checkSqliteState(workspace) {
  const dbPath = join(workspace, '.touchstone', 'state.db');
  assert(existsSync(dbPath), `缺少数据库文件：${dbPath}`);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name);
    assert(tables.includes('notes'), `sqlite_master 缺少 notes 表：${tables.join(',')}`);
    assert(
      tables.includes('schema_migrations'),
      `sqlite_master 缺少 schema_migrations 表：${tables.join(',')}`,
    );
    const migrations = db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((row) => row.version);
    assert(
      migrations.includes('0001_init.sql'),
      `schema_migrations 缺少 0001_init.sql：${migrations.join(',')}`,
    );
  } finally {
    db.close();
  }
}

export async function runSession5(driver, envPaths, ctx) {
  await ctx.check('RB-17', async () => {
    await waitForAppReady(driver);
  });
  await ctx.check('RB-18', async () => {
    await importAndSave(driver, envPaths);
    await checkSqliteState(envPaths.workspace);
  });
  await ctx.check('RB-19', async () => {
    await openSettingsPage(driver, 'diagnostics');
    await waitVisible(driver, 'diagnostics', 15_000);
    await driver.waitForEnabled('rebuild-db', 15_000);
    await driver.click('rebuild-db');
    const resultText = await driver.waitForText('rebuild-result', '已重建 1 篇笔记', 30_000);
    assert(resultText.includes('跳过 0 个文件'), `重建结果未显示跳过 0 个文件：${resultText}`);
    await closeSettings(driver);
    await driver.waitForText('note-row', NOTE_TITLE, 15_000);
  });
}

function checkLogHealth(envPaths) {
  const logPath = join(envPaths.logDir, 'touchstone.log');
  assert(existsSync(logPath), `缺少日志文件：${logPath}`);
  const text = readFileSync(logPath, 'utf8');
  const badLines = text.split('\n').filter((line) => hasErrorLevelLine(line));
  assert(badLines.length === 0, `${envPaths.mode} 日志出现 ERROR 行：${badLines[0] ?? ''}`);
  const crashLogs = readdirSync(envPaths.logDir).filter((name) => /^crash.*\.log$/.test(name));
  assert(crashLogs.length === 0, `${envPaths.mode} 日志目录存在崩溃日志：${crashLogs.join(',')}`);
}

export async function runSession6(driver, envPaths, ctx, otherEnv) {
  await ctx.check('RB-20', async () => {
    await waitForAppReady(driver);
    await driver.waitForText('note-row', NOTE_TITLE, 20_000);
    const bodies = libraryBodies(envPaths.workspace);
    assert(
      bodies.some((body) => body.includes('全量备份')),
      '重启后 workspace/library/*.md 正文缺少「全量备份」',
    );
    checkLogHealth(envPaths);
    checkLogHealth(otherEnv);
  });
}

export const SESSION_RUNNERS = {
  1: runSession1,
  2: runSession2,
  3: runSession3,
  4: runSession4,
  5: runSession5,
  6: runSession6,
};

export function sessionById(id) {
  const session = SESSIONS.find((item) => item.id === id);
  if (!session) throw new Error(`未知桌面 E2E 会话：${id}`);
  return session;
}
