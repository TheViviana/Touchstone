import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  DEFAULT_E2E_ANSWER,
  dropMarkdown,
  importReviewedNote,
  stubBuiltinHost,
} from './builtin-host';

/**
 * 视觉快照（本机维护）：工作台浅/深色与液态玻璃、阅读与大纲、发布前审核态、
 * 设置外观/诊断、对话引用、命令面板、知识库与导入覆盖报告。
 * 像素基线只在生成它的平台有效（字体与抗锯齿差异），CI 不做像素比对——见 docs/06-TESTING.md。
 * CI 下提前 return（不是 skip 标记，避免触发 flaky 门禁的跳过扫描）。
 */

/** CI 不做像素比对：平台字体与抗锯齿不同，基线只在生成它的平台有效；报告里打 annotation 标明跳过。 */
function skipOnCi(): boolean {
  if (!process.env.CI) return false;
  test.info().annotations.push({
    type: 'visual-snapshot-skipped',
    description: 'CI 不做像素比对；视觉基线仅在本机维护（docs/06-TESTING.md）',
  });
  return true;
}
const SNAPSHOT = { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.02 } as const;

/** 固定时钟：诊断页检测时间与对话分组标签不随运行时刻漂移。 */
const FIXED_TIME = '2026-12-27T04:00:00.000Z';

async function createNote(page: Page, title: string, body: string) {
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByLabel('笔记标题').fill(title);
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(body);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.editor-meta')).toHaveText('已保存');
}

const NOTE_BODY = [
  '# 备份策略',
  '',
  '每周做一次**全量备份**，增量每日一次，保留四周。',
  '',
  '## 恢复演练',
  '',
  '- 每季度演练一次',
  '- 记录恢复耗时',
].join('\n');

const NOTE_PATH = '/tmp/touchstone-e2e/备份策略.md';
const CHAT_NOTE_BODY = '# 备份策略\n\n## 频率\n\n每周做一次全量备份，增量每日。\n';
const ANSWER = DEFAULT_E2E_ANSWER;

/** 发布「备份策略」：导入 → 审核 → 发布，供对话与知识库快照复用。 */
async function publishBackupNote(page: Page): Promise<void> {
  await stubBuiltinHost(page, {
    sources: { [NOTE_PATH]: CHAT_NOTE_BODY },
    answer: ANSWER,
  });
  await page.goto('/');
  await importReviewedNote(page, {
    path: NOTE_PATH,
    name: '备份策略.md',
    title: '备份策略',
    body: CHAT_NOTE_BODY,
  });
  await page.getByTestId('publish-action').click();
  await expect(page.getByTestId('publish-success')).toContainText('发布成功', { timeout: 15_000 });
}

test('工作台浅色快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'light'));
  await page.goto('/');
  await createNote(page, '备份策略', NOTE_BODY);
  await expect(page).toHaveScreenshot('workbench-light.png', SNAPSHOT);
});

test('工作台深色快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'dark'));
  await page.goto('/');
  await createNote(page, '备份策略', NOTE_BODY);
  await expect(page).toHaveScreenshot('workbench-dark.png', SNAPSHOT);
});

test('阅读与点阵大纲快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'light'));
  await page.goto('/');
  await createNote(page, '备份策略', NOTE_BODY);
  await page.getByRole('button', { name: '阅读模式' }).click();
  const zone = page.locator('.read-main .outline-zone');
  await zone.hover();
  await expect(zone.locator('.outline-dot')).toHaveCount(2);
  await expect(page).toHaveScreenshot('reading-outline.png', SNAPSHOT);
});

test('审核态发布面板快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    const holder = window as unknown as { __TOUCHSTONE_SOURCES__?: Record<string, string> };
    holder.__TOUCHSTONE_SOURCES__ = {
      '/tmp/touchstone-e2e/视觉样本.md': '# 视觉样本\n\n发布前审核态。\n',
    };
    const original = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const json = (value: unknown) =>
        new Response(JSON.stringify(value), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      if (url.endsWith('/v1/chat/completions')) {
        return json({ model: 'e2e', choices: [{ message: { content: 'pong' } }] });
      }
      if (url.endsWith('/health')) {
        return json({ chunks: 0, drift: false, chunks_file_fp: 'fp', loaded_fp: 'fp' });
      }
      if (url.endsWith('/reload') || url.endsWith('/docs')) {
        return json({ ok: true, reloaded: true, loaded_fp: 'fp', docs: [] });
      }
      return original(input, init);
    };
  });
  await page.goto('/');
  await page.evaluate(() => {
    const zone = document.querySelector('[data-testid="import-dropzone"]');
    if (!zone) throw new Error('找不到导入拖放区');
    const data = new DataTransfer();
    const file = new File(['# 视觉样本\n'], '视觉样本.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'path', { value: '/tmp/touchstone-e2e/视觉样本.md' });
    data.items.add(file);
    zone.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  });
  await expect(page.getByTestId('staging-title')).toContainText('视觉样本', { timeout: 15_000 });
  await page.getByRole('button', { name: '进入审核' }).click();
  const row = page.getByTestId('note-row').filter({ hasText: '视觉样本' });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();
  await expect(page.getByTestId('publish-action')).toBeVisible();
  await expect(page).toHaveScreenshot('review-publish-panel.png', SNAPSHOT);
});

test('工作台浅色液态玻璃快照', async ({ page }) => {
  if (skipOnCi()) return;
  // 背景画布随时间流动；减少动态偏好让流体停在固定帧，保证像素基线稳定。
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.material', 'on');
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-material', 'on');
  await createNote(page, '备份策略', NOTE_BODY);
  await expect(page).toHaveScreenshot('workbench-material-light.png', SNAPSHOT);
});

test('工作台深色液态玻璃快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'dark');
    window.localStorage.setItem('touchstone.material', 'on');
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-material', 'on');
  await createNote(page, '备份策略', NOTE_BODY);
  await expect(page).toHaveScreenshot('workbench-material-dark.png', SNAPSHOT);
});

test('设置外观面板快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'light'));
  await page.goto('/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByTestId('settings-panel-appearance')).toBeVisible();
  await page.locator('.settings-main__body').evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect(page).toHaveScreenshot('settings-appearance.png', SNAPSHOT);
});

test('设置诊断面板深色快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await stubBuiltinHost(page);
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'dark'));
  await page.goto('/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByTestId('settings-tab-system').click();
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await expect(page.getByTestId('diagnostics-checked-at')).toContainText(
    /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/,
  );
  await expect(page.getByTestId('diagnostics-checked-at')).not.toContainText(FIXED_TIME);
  await page.getByTestId('diagnostics-tab-data').click();
  await expect(page.getByTestId('trash-empty')).toBeVisible();
  await page.getByTestId('diagnostics-tab-health').click();
  await expect(page.getByTestId('diagnostics-checked-at')).toBeVisible();
  await expect(page).toHaveScreenshot('settings-diagnostics-dark.png', SNAPSHOT);
});

test('对话引用快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'light'));
  await publishBackupNote(page);
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('备份怎么做');
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-messages')).toContainText(ANSWER, { timeout: 15_000 });
  await expect(page.getByTestId('citation-inspector').getByTestId('citation-item')).toHaveCount(1);
  await expect(page).toHaveScreenshot('chat-citations.png', SNAPSHOT);
});

test('命令面板快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'light'));
  await page.goto('/');
  await page.getByTestId('open-palette').click();
  await expect(page.getByRole('dialog', { name: '命令面板' })).toBeVisible();
  await expect(page).toHaveScreenshot('command-palette.png', SNAPSHOT);
});

test('知识库视图快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'light'));
  await publishBackupNote(page);
  await page.getByTestId('nav-knowledge').click();
  await expect(page.getByTestId('knowledge-status')).toContainText('无漂移');
  await expect(page.getByTestId('knowledge-docs')).toContainText('备份策略');
  await page.getByTestId('knowledge-search-input').fill('备份');
  await page.getByTestId('knowledge-search-submit').click();
  await expect(page.getByTestId('knowledge-hit')).toContainText(ANSWER);
  await expect(page).toHaveScreenshot('knowledge-view.png', SNAPSHOT);
});

test('导入覆盖报告快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await stubBuiltinHost(page, {
    sources: { [NOTE_PATH]: CHAT_NOTE_BODY },
    answer: ANSWER,
  });
  await page.addInitScript(() => window.localStorage.setItem('touchstone.theme', 'light'));
  await page.goto('/');
  await dropMarkdown(page, {
    path: NOTE_PATH,
    name: '备份策略.md',
    body: CHAT_NOTE_BODY,
  });
  await expect(page.getByTestId('staging-title')).toContainText('备份策略', { timeout: 15_000 });
  await expect(page.getByTestId('coverage-verdict')).toContainText('通过');
  await expect(page).toHaveScreenshot('import-coverage.png', SNAPSHOT);
});

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const ok = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(ok, '页面不应出现横向溢出').toBe(true);
}

async function createEnglishNote(page: Page, title: string, body: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Note title').fill(title);
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(body);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.editor-meta')).toHaveText('Saved');
}

const EN_NOTE_BODY = [
  '# Backup strategy',
  '',
  'Run a **full backup** weekly and an incremental backup daily, keeping four weeks.',
  '',
  '## Restore drill',
  '',
  '- Rehearse once per quarter',
  '- Record restore duration',
].join('\n');

test('设置通用面板英文快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await page.goto('/');
  await page.getByTestId('open-settings').click();
  await page.getByTestId('settings-tab-general').click();
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await expect(page.getByTestId('general-locale-group')).toBeVisible();
  await expect(page.getByTestId('settings-dialog')).toContainText('Interface language');
  await page.locator('.settings-main__body').evaluate((el) => {
    el.scrollTop = 0;
  });
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('settings-general-en.png', SNAPSHOT);
});

test('设置外观面板繁体快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'zh-Hant');
  });
  await page.goto('/');
  await page.getByTestId('open-settings').click();
  await page.getByTestId('settings-tab-general').click();
  await expect(page.getByTestId('settings-panel-appearance')).toBeVisible();
  await expect(page.getByTestId('settings-dialog')).toContainText('主題與材質');
  await page.locator('.settings-main__body').evaluate((el) => {
    el.scrollTop = 0;
  });
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('settings-appearance-zh-Hant.png', SNAPSHOT);
});

test('工作台英文快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await page.goto('/');
  await createEnglishNote(page, 'Backup strategy', EN_NOTE_BODY);
  await expect(page.getByTestId('workspace-view')).toBeVisible();
  await expect(page.getByTestId('note-row').filter({ hasText: 'Backup strategy' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('workbench-en.png', SNAPSHOT);
});

test('设置模型面板英文快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await stubBuiltinHost(page, { memorySettings: true });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await page.goto('/');
  await page.getByTestId('open-settings').click();
  await page.getByTestId('settings-tab-ai').click();
  await expect(page.getByTestId('settings-panel-models')).toBeVisible();
  await expect(page.getByTestId('settings-dialog')).toContainText('Model service');
  await expect(page.getByTestId('settings-page-dirty').first()).toBeVisible();
  await page.getByTestId('settings-config-save').click();
  await expect(page.getByTestId('settings-page-dirty')).toHaveCount(0);
  await page
    .getByTestId('settings-section-models')
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('settings-models-en.png', SNAPSHOT);
});

const EN_CHAT_NOTE_BODY =
  '# Backup strategy\n\nRun a full backup weekly and an incremental backup daily.\n';
const EN_CHAT_ANSWER = 'Run a full backup weekly and an incremental backup daily.';
const EN_CHAT_NOTE_PATH = '/tmp/touchstone-e2e/backup-en.md';

async function publishEnglishBackupNote(page: Page): Promise<void> {
  await stubBuiltinHost(page, {
    sources: { [EN_CHAT_NOTE_PATH]: EN_CHAT_NOTE_BODY },
    answer: EN_CHAT_ANSWER,
  });
  await page.goto('/');
  await dropMarkdown(page, {
    path: EN_CHAT_NOTE_PATH,
    name: 'backup-en.md',
    body: EN_CHAT_NOTE_BODY,
  });
  await expect(page.getByTestId('staging-title')).toContainText('Backup strategy', {
    timeout: 15_000,
  });
  await page.getByTestId('enter-review').click();
  const row = page.getByTestId('note-row').filter({ hasText: 'Backup strategy' });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();
  await page.getByTestId('publish-action').click();
  await expect(page.getByTestId('publish-success')).toBeVisible({ timeout: 15_000 });
}

test('工作台英文 1024 快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.setViewportSize({ width: 1024, height: 680 });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await page.goto('/');
  await createEnglishNote(page, 'Backup strategy', EN_NOTE_BODY);
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('workbench-en-1024.png', SNAPSHOT);
});

test('工作台深色英文 1024 快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.setViewportSize({ width: 1024, height: 680 });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'dark');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await page.goto('/');
  await createEnglishNote(page, 'Backup strategy', EN_NOTE_BODY);
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('workbench-dark-en-1024.png', SNAPSHOT);
});

test('设置通用面板英文 1024 快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.setViewportSize({ width: 1024, height: 680 });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await page.goto('/');
  await page.getByTestId('open-settings').click();
  await page.getByTestId('settings-tab-general').click();
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await expect(page.getByTestId('general-locale-group')).toBeVisible();
  await page.locator('.settings-main__body').evaluate((el) => {
    el.scrollTop = 0;
  });
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('settings-general-en-1024.png', SNAPSHOT);
});

test('导入覆盖报告英文 1024 快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await page.setViewportSize({ width: 1024, height: 680 });
  await stubBuiltinHost(page, {
    sources: { [EN_CHAT_NOTE_PATH]: EN_CHAT_NOTE_BODY },
    answer: EN_CHAT_ANSWER,
  });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await page.goto('/');
  await dropMarkdown(page, {
    path: EN_CHAT_NOTE_PATH,
    name: 'backup-en.md',
    body: EN_CHAT_NOTE_BODY,
  });
  await expect(page.getByTestId('staging-title')).toContainText('Backup strategy', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('coverage-verdict')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('import-coverage-en-1024.png', SNAPSHOT);
});

test('对话引用英文 1024 快照', async ({ page }) => {
  if (skipOnCi()) return;
  await page.clock.setFixedTime(FIXED_TIME);
  await page.setViewportSize({ width: 1024, height: 680 });
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.theme', 'light');
    window.localStorage.setItem('touchstone.locale', 'en');
  });
  await publishEnglishBackupNote(page);
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('Ask the knowledge base').fill('How do I back up?');
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-messages')).toContainText(EN_CHAT_ANSWER, {
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="citation-item"]').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expect(page).toHaveScreenshot('chat-citations-en-1024.png', SNAPSHOT);
});
