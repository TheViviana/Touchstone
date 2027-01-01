import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  ASSERTIONS,
  ASSERTIONS_TOTAL,
  ASSERTION_IDS,
  CI_DESKTOP_TIMEOUT_MINUTES,
  OVERALL_TIMEOUT_DEFAULT_MS,
  REQUIRED_TESTIDS,
  SESSION_COUNT,
  SESSIONS,
} from '../e2e-desktop/assertions.mjs';

const ROOT = process.cwd();

function uiSources() {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name)) files.push(readFileSync(full, 'utf8'));
    }
  };
  walk(join(ROOT, 'src/ui'));
  return files.join('\n');
}

function ciJobBlock(jobName) {
  const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const lines = ci.split('\n');
  const start = lines.findIndex((line) => new RegExp(`^ {2}${jobName}:\\s*$`).test(line));
  assert.ok(start >= 0, `CI 缺少 job：${jobName}`);
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^ {2}[a-z0-9-]+:\s*$/.test(lines[index])) {
      end = index;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

test('桌面 E2E 清单固定 6 个会话 / 20 条断言且 ID 不重号', () => {
  assert.equal(SESSION_COUNT, 6);
  assert.equal(ASSERTIONS_TOTAL, 20);
  assert.equal(SESSIONS.length, 6);
  assert.equal(ASSERTIONS.length, 20);
  assert.equal(ASSERTION_IDS.length, 20);
  assert.equal(new Set(ASSERTION_IDS).size, 20);
  for (let index = 0; index < 20; index += 1) {
    assert.equal(ASSERTION_IDS[index], `RB-${String(index + 1).padStart(2, '0')}`);
  }
  assert.deepEqual(
    SESSIONS.map((item) => item.assertions.length),
    [4, 4, 4, 4, 3, 1],
  );
});

test('清单覆盖导入/发布/问答/撤回/设置/迁移六类流程', () => {
  const categories = new Set(ASSERTIONS.map((item) => item.category));
  for (const required of ['导入', '发布', '问答', '撤回', '设置', '迁移']) {
    assert.ok(categories.has(required), `清单缺少流程类别：${required}`);
  }
});

test('run.mjs --list 不启动驱动/mock/应用即可打印 6 会话与 20 断言', () => {
  const result = spawnSync(process.execPath, ['scripts/e2e-desktop/run.mjs', '--list'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      TOUCHSTONE_BINARY: '/nonexistent/touchstone',
      TAURI_DRIVER_BIN: '/nonexistent/tauri-driver',
      TOUCHSTONE_E2E_TIMEOUT_MS: '1',
    },
    timeout: 15_000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes('e2e-desktop sessions: 6'));
  assert.ok(result.stdout.includes('e2e-desktop assertions: 20'));
  assert.equal((result.stdout.match(/^Session \d+ ·/gm) ?? []).length, 6);
  const listedIds = [...result.stdout.matchAll(/\bRB-\d{2}\b/g)].map((match) => match[0]);
  assert.equal(listedIds.length, 20);
  assert.equal(new Set(listedIds).size, 20);
  assert.deepEqual(listedIds, ASSERTION_IDS);
});

test('看门狗默认 15 分钟且 CI e2e-desktop job timeout-minutes 为 30', () => {
  assert.equal(OVERALL_TIMEOUT_DEFAULT_MS, 15 * 60 * 1000);
  assert.equal(CI_DESKTOP_TIMEOUT_MINUTES, 30);
  const runSource = readFileSync(join(ROOT, 'scripts/e2e-desktop/run.mjs'), 'utf8');
  assert.ok(runSource.includes('TOUCHSTONE_E2E_TIMEOUT_MS'));
  assert.ok(runSource.includes('OVERALL_TIMEOUT_DEFAULT_MS'));
  assert.ok(runSource.includes('session-${id}-failure.png'));
  assert.ok(runSource.includes('assertionsTotal'));
  const block = ciJobBlock('e2e-desktop');
  assert.match(block, /timeout-minutes:\s*30\b/);
  assert.match(block, /脚本看门狗 15 分钟/);
});

test('流程使用的关键 data-testid 均在 src/ui 中存在', () => {
  const ui = uiSources();
  for (const testId of REQUIRED_TESTIDS) {
    assert.ok(ui.includes(`data-testid="${testId}"`), `src/ui 缺少 data-testid="${testId}"`);
  }
  const leftNav = readFileSync(join(ROOT, 'src/ui/shell/LeftNav.tsx'), 'utf8');
  assert.ok(leftNav.includes('data-testid={`nav-${item.route}`}'));
  for (const route of ['chat', 'workspace', 'knowledge']) {
    assert.ok(
      leftNav.includes(`'${route}'`) || leftNav.includes(`"${route}"`),
      `LeftNav 缺少路由 ${route}`,
    );
  }
  const pageHeader = readFileSync(join(ROOT, 'src/ui/settings/SettingsPageHeader.tsx'), 'utf8');
  assert.ok(pageHeader.includes('data-testid="settings-page-effect"'));
  const card = readFileSync(join(ROOT, 'src/ui/settings/SettingsCard.tsx'), 'utf8');
  assert.ok(card.includes('data-testid={testId}'));
  const modelsPanel = readFileSync(join(ROOT, 'src/ui/settings/ModelsPanel.tsx'), 'utf8');
  assert.ok(modelsPanel.includes('testId="settings-card-models-key"'));
  const tabs = readFileSync(join(ROOT, 'src/ui/settings/SettingsPrimaryTabs.tsx'), 'utf8');
  assert.ok(tabs.includes('data-testid={`settings-tab-${tab.id}`}'));
  assert.ok(tabs.includes('data-testid="settings-tabs"'));
  const pageBody = readFileSync(join(ROOT, 'src/ui/settings/SettingsPageBody.tsx'), 'utf8');
  assert.ok(pageBody.includes('data-testid={`settings-section-${page.id}`}'));
  assert.ok(!pageBody.includes('settings-state-toggle'));
  const flowsSource = readFileSync(join(ROOT, 'scripts/e2e-desktop/flows.mjs'), 'utf8');
  assert.ok(flowsSource.includes('settings-tab-${tab}'));
  assert.ok(!flowsSource.includes('settings-state-toggle'));
  const pages = readFileSync(join(ROOT, 'src/ui/settings/settings-pages.ts'), 'utf8');
  for (const page of ["id: 'models'", "id: 'rag'", "id: 'diagnostics'"]) {
    assert.ok(pages.includes(page), `settings-pages 缺少页面 ${page}`);
  }
});

test('每个会话都有对应流程函数且失败截图/日志产物齐全', () => {
  const flows = readFileSync(join(ROOT, 'scripts/e2e-desktop/flows.mjs'), 'utf8');
  for (const id of [1, 2, 3, 4, 5, 6]) {
    assert.ok(
      flows.includes(`export async function runSession${id}(`),
      `flows 缺少 runSession${id}`,
    );
  }
  const runSource = readFileSync(join(ROOT, 'scripts/e2e-desktop/run.mjs'), 'utf8');
  assert.ok(runSource.includes('summary.json'));
  assert.ok(runSource.includes('run.log'));
  assert.ok(runSource.includes('session-${id}-failure.png'));
  assert.ok(runSource.includes('2_000'));
});

test('WebDriver fill 同时支持原生输入框与 contenteditable 编辑器', () => {
  const source = readFileSync(join(ROOT, 'scripts/e2e-desktop/webdriver.mjs'), 'utf8');
  assert.ok(source.includes('el.isContentEditable'), 'fill 缺少 contenteditable 分支');
  assert.ok(source.includes('el.textContent = arguments[1]'), 'fill 未写入 contenteditable 文本');
  assert.ok(source.includes("new InputEvent('input'"), 'fill 未派发 input 事件');
  assert.ok(source.includes('selectNodeContents(el)'), 'fill 未把光标放到末尾');
});
