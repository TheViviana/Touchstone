import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { stubBuiltinHost } from './builtin-host';

const NATIVE_NAMES = [
  '简体中文',
  '繁體中文',
  '中文',
  '英文',
  '日文',
  '韩文',
  '法文',
  '德文',
  '西班牙文',
];

async function expectNoCjk(
  locator: Locator,
  label: string,
  allowed: readonly string[] = [],
): Promise<void> {
  let text = await locator.innerText();
  for (const item of allowed) text = text.replaceAll(item, '');
  const match = text.match(/[\u4e00-\u9fff]+/);
  expect(match, `${label} 仍含中文：${match?.[0] ?? ''}`).toBeNull();
}

async function openSettings(page: Page): Promise<void> {
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await page.getByTestId('settings-tab-general').click();
  await expect(page.getByTestId('settings-panel-language')).toBeVisible();
}

async function expectLocale(page: Page, lang: string, locale: string): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator('html')).toHaveAttribute('data-locale', locale);
}

test('默认简体：html lang/data-locale、设置导航与语言三档选中态', async ({ page }) => {
  await stubBuiltinHost(page);
  await page.goto('/');
  await expectLocale(page, 'zh-CN', 'zh-Hans');
  await openSettings(page);
  const dialog = page.getByTestId('settings-dialog');
  await expect(page.getByTestId('general-locale-group')).toBeVisible();
  await expect(page.getByTestId('general-locale-zh-Hans')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('general-locale-zh-Hant')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('general-locale-en')).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog).toContainText('设置');
  await expect(dialog).toContainText('界面语言');
  await expect(dialog).toContainText('主题与材质');
});

test('切换 English 即时生效：属性、localStorage、设置、壳层与内置技能', async ({ page }) => {
  await stubBuiltinHost(page);
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('general-locale-en').click();
  await expectLocale(page, 'en', 'en');
  expect(await page.evaluate(() => window.localStorage.getItem('touchstone.locale'))).toBe('en');

  const dialog = page.getByTestId('settings-dialog');
  await expect(page.getByTestId('general-locale-en')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog).toContainText('Settings');
  await expect(dialog).toContainText('Interface language');
  await expect(dialog).toContainText('Theme & material');
  await expectNoCjk(dialog, '英文设置窗口（通用页）', NATIVE_NAMES);

  await expect(page.getByTestId('settings-tab-general')).toContainText('General');
  await expectNoCjk(dialog, '英文设置页（通用页）', NATIVE_NAMES);
  await page.getByTestId('settings-tab-assistant').click();
  await expect(page.getByTestId('settings-panel-skills')).toBeVisible();
  const skills = page.getByTestId('skill-list');
  await expect(skills).toContainText('Brainstorming');
  await expect(skills).toContainText('Summarize');
  await expectNoCjk(skills, '英文内置技能列表');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-dialog')).toHaveCount(0);
  await expect(page.getByTestId('nav-workspace')).toHaveAttribute('aria-label', 'Workspace');
  await expect(page.getByTestId('nav-chat')).toHaveAttribute('aria-label', 'Chat');
  await expect(page.getByTestId('nav-knowledge')).toHaveAttribute('aria-label', 'Knowledge base');
  await expect(page.getByTestId('open-settings')).toHaveAttribute('aria-label', 'Settings');
  await expect(page.getByRole('button', { name: 'New', exact: true })).toBeVisible();
  await expectNoCjk(page.locator('.left-nav'), '英文左侧导航');
});

test('刷新持久化：English 保持，且新会话默认标题为英文', async ({ page }) => {
  await stubBuiltinHost(page);
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('general-locale-en').click();
  await expectLocale(page, 'en', 'en');
  await page.reload();
  await expectLocale(page, 'en', 'en');
  expect(await page.evaluate(() => window.localStorage.getItem('touchstone.locale'))).toBe('en');

  await openSettings(page);
  await expect(page.getByTestId('settings-dialog')).toContainText('Interface language');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByTestId('nav-chat').click();
  await expect(page.getByTestId('chat-new')).toContainText('New chat');
  await expect(page.getByTestId('chat-input')).toHaveAttribute(
    'aria-label',
    'Ask the knowledge base',
  );
});

test('繁體中文：属性、持久化与切回简体', async ({ page }) => {
  await stubBuiltinHost(page);
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('general-locale-zh-Hant').click();
  await expectLocale(page, 'zh-TW', 'zh-Hant');
  expect(await page.evaluate(() => window.localStorage.getItem('touchstone.locale'))).toBe(
    'zh-Hant',
  );
  const dialog = page.getByTestId('settings-dialog');
  await expect(dialog).toContainText('設定');
  await expect(dialog).toContainText('介面語言');
  await expect(dialog).toContainText('儲存');
  await expect(page.getByTestId('general-locale-zh-Hant')).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expectLocale(page, 'zh-TW', 'zh-Hant');
  await openSettings(page);
  await expect(page.getByTestId('settings-dialog')).toContainText('介面語言');

  await page.getByTestId('general-locale-zh-Hans').click();
  await expectLocale(page, 'zh-CN', 'zh-Hans');
  expect(await page.evaluate(() => window.localStorage.getItem('touchstone.locale'))).toBe(
    'zh-Hans',
  );
  await expect(page.getByTestId('settings-dialog')).toContainText('界面语言');
});

test('异常 locale 回落简体且不抛错', async ({ page }) => {
  await stubBuiltinHost(page);
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.locale', 'xx-invalid');
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expectLocale(page, 'zh-CN', 'zh-Hans');
  await expect(page.getByTestId('app-crash-fallback')).toHaveCount(0);
  await openSettings(page);
  await expect(page.getByTestId('settings-dialog')).toContainText('界面语言');
  expect(errors).toEqual([]);
});

test('English 界面走查：设置各页、主工作区与对话页无残留中文界面文案', async ({ page }) => {
  await stubBuiltinHost(page);
  await page.addInitScript(() => window.localStorage.setItem('touchstone.locale', 'en'));
  await page.goto('/');
  await expectLocale(page, 'en', 'en');
  await openSettings(page);
  const dialog = page.getByTestId('settings-dialog');
  const tabs: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]> = [
    [
      'general',
      [
        ['language', 'settings-panel-language'],
        ['appearance', 'settings-panel-appearance'],
        ['editor', 'settings-panel-editor'],
      ],
    ],
    [
      'ai',
      [
        ['models', 'settings-panel-models'],
        ['tasks', 'settings-panel-tasks'],
        ['chat', 'settings-panel-chat'],
      ],
    ],
    [
      'knowledge',
      [
        ['rag', 'settings-panel-rag'],
        ['import', 'settings-panel-import'],
      ],
    ],
    [
      'media',
      [
        ['image', 'settings-panel-image'],
        ['speech', 'settings-panel-speech'],
      ],
    ],
    [
      'assistant',
      [
        ['skills', 'settings-panel-skills'],
        ['prompts', 'settings-panel-prompts'],
      ],
    ],
    ['system', [['diagnostics', 'diagnostics']]],
  ];
  for (const [tab, pages] of tabs) {
    await page.getByTestId(`settings-tab-${tab}`).click();
    await expect(page.getByTestId(`settings-tab-${tab}`)).toHaveAttribute('aria-current', 'page');
    for (const [id, panel] of pages) {
      await expect(page.getByTestId(panel)).toBeVisible();
      await expectNoCjk(dialog, `英文设置页 ${id}`, NATIVE_NAMES);
    }
  }
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-dialog')).toHaveCount(0);

  await expectNoCjk(page.locator('.left-nav'), '英文主工作区左侧导航');
  await expectNoCjk(page.getByTestId('workspace-view'), '英文主工作区');

  await page.getByTestId('nav-chat').click();
  const chat = page.getByTestId('chat-view');
  await expect(chat).toBeVisible();
  await expectNoCjk(chat, '英文对话页');
});
