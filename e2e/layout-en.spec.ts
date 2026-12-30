import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_E2E_ANSWER, dropMarkdown, stubBuiltinHost } from './builtin-host';

/**
 * 英文界面布局回归：在 1280×720 与 1024×680 下，英文与简体都不出现横向溢出、
 * 关键控件文字不被裁切、设置导航保持单项 48px、暂存操作按钮完整可读。
 */

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1024, height: 680 },
] as const;

const SETTINGS_NAV_IDS = [
  'general',
  'appearance',
  'editor',
  'models',
  'image',
  'speech',
  'routing',
  'rag',
  'import',
  'prompts',
  'skills',
  'diagnostics',
] as const;

const NOTE_BODY = [
  '# Backup strategy',
  '',
  'Run a **full backup** weekly and an incremental backup daily, keeping four weeks.',
  '',
  '## Restore drill',
  '',
  '- Rehearse once per quarter',
  '- Record restore duration',
].join('\n');

const NOTE_PATH = '/tmp/touchstone-e2e/layout-en.md';

interface LocaleCase {
  locale: 'en' | 'zh-Hans';
  newLabel: string;
  titleLabel: string;
  saveLabel: string;
  savedText: string;
  chatInputLabel: string;
  statLabels: readonly string[];
  publishHint: string;
  stagingLabels: readonly string[];
  rerankLabel: string;
}

const CASES: readonly LocaleCase[] = [
  {
    locale: 'en',
    newLabel: 'New',
    titleLabel: 'Note title',
    saveLabel: 'Save',
    savedText: 'Saved',
    chatInputLabel: 'Ask the knowledge base',
    statLabels: ['Notes', 'Tags', 'Verified', 'Open'],
    publishHint: 'Needs review',
    stagingLabels: ['Enter review', 'Save and re-measure', 'Clean body', 'Retransform', 'Discard'],
    rerankLabel: 'Rerank',
  },
  {
    locale: 'zh-Hans',
    newLabel: '新建',
    titleLabel: '笔记标题',
    saveLabel: '保存',
    savedText: '已保存',
    chatInputLabel: '向知识库提问',
    statLabels: ['笔记', '标签', '已验证', '待验证'],
    publishHint: '需先审核通过才能发布',
    stagingLabels: ['进入审核', '保存并重测', '清洗正文', '重转', '丢弃'],
    rerankLabel: '重排分',
  },
];

async function prepare(page: Page, locale: LocaleCase['locale']): Promise<void> {
  await stubBuiltinHost(page, {
    sources: { [NOTE_PATH]: NOTE_BODY },
    answer: DEFAULT_E2E_ANSWER,
  });
  await page.addInitScript((value) => {
    window.localStorage.setItem('touchstone.locale', value);
    window.localStorage.setItem('touchstone.theme', 'light');
  }, locale);
}

async function expectNoHorizontalOverflow(page: Page, selectors: string[]): Promise<void> {
  const violations = await page.evaluate((list) => {
    const found: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > window.innerWidth + 1) {
      found.push(`document ${doc.scrollWidth}/${window.innerWidth}`);
    }
    for (const selector of list) {
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        if (el.scrollWidth > el.clientWidth + 1) {
          found.push(`${selector} ${el.scrollWidth}/${el.clientWidth}`);
        }
      }
    }
    return found;
  }, selectors);
  expect(violations, '不应出现横向溢出').toEqual([]);
}

async function expectControlsComplete(page: Page, selectors: string[]): Promise<void> {
  const violations = await page.evaluate((list) => {
    const found: string[] = [];
    for (const selector of list) {
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        if (el.scrollWidth > el.clientWidth + 1) {
          const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
          found.push(`${selector} "${text}" ${el.scrollWidth}/${el.clientWidth}`);
        }
      }
    }
    return found;
  }, selectors);
  expect(violations, '关键控件文字不应被裁切').toEqual([]);
}

async function createNote(page: Page, item: LocaleCase): Promise<void> {
  await page.getByRole('button', { name: item.newLabel, exact: true }).click();
  await page.getByLabel(item.titleLabel).fill('Backup strategy');
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(NOTE_BODY);
  await page.getByRole('button', { name: item.saveLabel, exact: true }).click();
  await expect(page.locator('.editor-meta')).toHaveText(item.savedText);
}

for (const item of CASES) {
  for (const viewport of VIEWPORTS) {
    const tag = `${item.locale} ${viewport.width}×${viewport.height}`;

    test(`设置导航 12 项保持单行 48px 且无溢出 · ${tag}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await prepare(page, item.locale);
      await page.goto('/');
      await page.getByTestId('open-settings').click();
      await expect(page.getByTestId('settings-dialog')).toBeVisible();

      const nav = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll<HTMLElement>('.settings-nav__item'));
        const list = document.querySelector<HTMLElement>('.settings-nav__list');
        return {
          count: items.length,
          heights: items.map((el) => Math.round(el.getBoundingClientRect().height)),
          hintHeights: items.map((el) => {
            const hint = el.querySelector<HTMLElement>('.settings-nav__hint');
            return hint ? Math.round(hint.getBoundingClientRect().height) : 0;
          }),
          clippedHints: items.filter((el) => {
            const hint = el.querySelector<HTMLElement>('.settings-nav__hint');
            return hint ? hint.scrollWidth > hint.clientWidth + 1 : false;
          }).length,
          listVisible: list ? list.clientHeight : 0,
          listScrollHeight: list ? list.scrollHeight : 0,
        };
      });
      expect(nav.count).toBe(12);
      for (const height of nav.heights) expect(Math.abs(height - 48)).toBeLessThanOrEqual(1);
      for (const height of nav.hintHeights) expect(height).toBeLessThanOrEqual(20);
      expect(nav.clippedHints).toBe(0);
      expect(nav.listVisible).toBeGreaterThan(0);
      expect(nav.listScrollHeight).toBeGreaterThanOrEqual(nav.listVisible);

      // 选中底部项后必须可完整滚入列表可视区（Linux 字体回退下滚动取整可能差 1–2px）。
      const diagnostics = page.getByTestId('settings-nav-diagnostics');
      await diagnostics.click();
      await expect(diagnostics).toHaveAttribute('aria-current', 'page');
      const visibility = await page.evaluate(() => {
        const item = document.querySelector<HTMLElement>(
          '[data-testid="settings-nav-diagnostics"]',
        );
        const list = document.querySelector<HTMLElement>('.settings-nav__list');
        if (!item || !list) return { ok: false };
        item.scrollIntoView({ block: 'end' });
        const a = item.getBoundingClientRect();
        const b = list.getBoundingClientRect();
        return {
          ok: a.top >= b.top - 2 && a.bottom <= b.bottom + 2,
          item: [Math.round(a.top), Math.round(a.bottom)],
          list: [Math.round(b.top), Math.round(b.bottom)],
          scrollTop: Math.round(list.scrollTop),
          scrollHeight: list.scrollHeight,
          clientHeight: list.clientHeight,
        };
      });
      expect(visibility.ok, JSON.stringify(visibility)).toBe(true);

      for (const id of SETTINGS_NAV_IDS) {
        await page.getByTestId(`settings-nav-${id}`).click();
        await expect(page.getByTestId('settings-dialog')).toBeVisible();
        await expectNoHorizontalOverflow(page, [
          '[data-testid="settings-dialog"]',
          '.settings-nav',
          '.settings-main',
        ]);
        await expectControlsComplete(page, [
          '.settings-main .button',
          '.settings-main .seg button',
        ]);
      }
    });

    test(`工作台统计标签与笔记头条完整可读 · ${tag}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await prepare(page, item.locale);
      await page.goto('/');
      await expect(page.getByTestId('workspace-view')).toBeVisible();

      const stats = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('.stat__label')).map((el) => ({
          text: (el.textContent ?? '').trim(),
          sw: el.scrollWidth,
          cw: el.clientWidth,
          textOverflow: getComputedStyle(el).textOverflow,
        })),
      );
      expect(stats.map((stat) => stat.text)).toEqual([...item.statLabels]);
      for (const stat of stats) {
        expect(stat.sw, `统计标签 ${stat.text} 不应被省略`).toBeLessThanOrEqual(stat.cw + 1);
      }
      await expectNoHorizontalOverflow(page, ['.stats', '.sidebar']);

      await createNote(page, item);
      const headerHeight = await page.evaluate(() =>
        Math.round(
          document.querySelector<HTMLElement>('.note-header')?.getBoundingClientRect().height ?? 0,
        ),
      );
      // 与简体同高：1280 下草稿笔记头条 107px，1024 下 139px（均按容器折行）。
      expect(headerHeight).toBeLessThanOrEqual(viewport.width >= 1280 ? 108 : 140);
      await expectNoHorizontalOverflow(page, [
        '.editor',
        '.note-header',
        '.note-header__row--main',
        '.note-header__row--sub',
        '.publish-panel__row',
      ]);
      await expectControlsComplete(page, [
        '.note-header .button',
        '.note-header select',
        '.note-header .seg button',
      ]);
      // 按钮必须完整落在编辑卡可视范围内（未被 overflow: hidden 裁掉）。
      const outside = await page.evaluate(() => {
        const card = document.querySelector<HTMLElement>('.editor');
        if (!card) return ['missing editor'];
        const bounds = card.getBoundingClientRect();
        const bad: string[] = [];
        for (const el of card.querySelectorAll<HTMLElement>('.note-header .button')) {
          const rect = el.getBoundingClientRect();
          if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) {
            bad.push(
              `${(el.textContent ?? '').trim()} ${Math.round(rect.left)}..${Math.round(rect.right)}`,
            );
          }
        }
        return bad;
      });
      expect(outside, '笔记头条按钮不应被编辑卡裁切').toEqual([]);

      const hint = page.locator('.publish-panel__hint');
      await expect(hint).toBeVisible();
      await expect(hint).toHaveText(item.publishHint);
      await expect(hint).toHaveAttribute('title', item.publishHint);
    });

    test(`暂存操作按钮完整可读且不重叠 · ${tag}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await prepare(page, item.locale);
      await page.goto('/');
      await expect(page.getByTestId('workspace-view')).toBeVisible();
      await dropMarkdown(page, { path: NOTE_PATH, name: 'layout-en.md', body: NOTE_BODY });
      await expect(page.getByTestId('staging-title')).toContainText('Backup strategy', {
        timeout: 15_000,
      });

      const buttons = await page.evaluate(() => {
        const row = document.querySelector<HTMLElement>('.staging-actions');
        if (!row) return null;
        const rowRect = row.getBoundingClientRect();
        const list = Array.from(row.querySelectorAll<HTMLElement>('.button')).map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            text: (el.textContent ?? '').trim(),
            sw: el.scrollWidth,
            cw: el.clientWidth,
            height: Math.round(rect.height),
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
          };
        });
        return {
          row: { sw: row.scrollWidth, cw: row.clientWidth, right: rowRect.right },
          list,
        };
      });
      expect(buttons).not.toBeNull();
      if (!buttons) return;
      expect(buttons.list.map((button) => button.text)).toEqual([...item.stagingLabels]);
      expect(buttons.row.sw).toBeLessThanOrEqual(buttons.row.cw + 1);
      for (const button of buttons.list) {
        expect(button.sw, `${button.text} 不应被裁切`).toBeLessThanOrEqual(button.cw + 1);
        expect(Math.abs(button.height - 28)).toBeLessThanOrEqual(1);
        expect(button.right).toBeLessThanOrEqual(buttons.row.right + 1);
      }
      for (let i = 0; i < buttons.list.length; i += 1) {
        for (let j = i + 1; j < buttons.list.length; j += 1) {
          const a = buttons.list[i];
          const b = buttons.list[j];
          const sameRow = Math.abs(a.top - b.top) < 2;
          if (sameRow) {
            const gap = Math.max(a.left, b.left) - Math.min(a.right, b.right);
            expect(gap, `${a.text} 与 ${b.text} 不应重叠`).toBeGreaterThanOrEqual(3.5);
          }
        }
      }
      await expectNoHorizontalOverflow(page, [
        '.staging-actions',
        '.rail__panel',
        '.staging-panel',
      ]);

      await page.getByTestId('enter-review').click();
      const row = page.getByTestId('note-row').first();
      await expect(row).toBeVisible({ timeout: 10_000 });
      await row.click();
      await expect(page.getByTestId('publish-action')).toBeVisible();
      await expectNoHorizontalOverflow(page, ['.editor', '.note-header', '.rail__panel']);
      await expectControlsComplete(page, ['.note-header .button', '.publish-panel .button']);
    });

    test(`对话引用检查器字段名保持单行 · ${tag}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await prepare(page, item.locale);
      await page.goto('/');
      await dropMarkdown(page, { path: NOTE_PATH, name: 'layout-en.md', body: NOTE_BODY });
      await expect(page.getByTestId('staging-title')).toContainText('Backup strategy', {
        timeout: 15_000,
      });
      await page.getByTestId('enter-review').click();
      const row = page.getByTestId('note-row').first();
      await expect(row).toBeVisible({ timeout: 10_000 });
      await row.click();
      await page.getByTestId('publish-action').click();
      await expect(page.getByTestId('publish-success')).toBeVisible({ timeout: 15_000 });
      await expectNoHorizontalOverflow(page, ['.editor', '.note-header']);

      await page.getByTestId('nav-chat').click();
      await page.getByLabel(item.chatInputLabel).fill('How do I back up?');
      await page.getByTestId('chat-send').click();
      await expect(page.getByTestId('chat-messages')).toContainText(DEFAULT_E2E_ANSWER, {
        timeout: 15_000,
      });
      await expect(
        page.getByTestId('citation-inspector').getByTestId('citation-item').first(),
      ).toBeVisible();
      await expect(page.locator('.citation-inspector__field').first()).toBeVisible();
      const fields = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('.citation-inspector__field')).map(
          (field) => {
            const dt = field.querySelector<HTMLElement>('dt');
            return {
              label: (dt?.textContent ?? '').trim(),
              height: Math.round(dt?.getBoundingClientRect().height ?? 0),
              sw: dt ? dt.scrollWidth : 0,
              cw: dt ? dt.clientWidth : 0,
            };
          },
        ),
      );
      const rerank = fields.find((field) => field.label === item.rerankLabel);
      expect(rerank, '应显示重排字段').toBeTruthy();
      for (const field of fields) {
        expect(field.height, `${field.label} 字段名不应折行`).toBeLessThanOrEqual(20);
        expect(field.sw, `${field.label} 字段名不应被裁切`).toBeLessThanOrEqual(field.cw + 1);
      }
      await expectNoHorizontalOverflow(page, ['.chat', '.citation-inspector', '.chat-composer']);
    });
  }
}

test('英文已审核笔记头条与简体同为两行 · 1280×720', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await prepare(page, 'en');
  await page.goto('/');
  await dropMarkdown(page, { path: NOTE_PATH, name: 'layout-en.md', body: NOTE_BODY });
  await expect(page.getByTestId('staging-title')).toContainText('Backup strategy', {
    timeout: 15_000,
  });
  await page.getByTestId('enter-review').click();
  const row = page.getByTestId('note-row').first();
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();
  await page.getByLabel('Note title').fill('心智操作系统');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.editor-meta')).toHaveText('Saved');
  const header = await page.evaluate(() => {
    const head = document.querySelector<HTMLElement>('.note-header');
    const rows = Array.from(head?.querySelectorAll<HTMLElement>('.note-header__row') ?? []).map(
      (r) => Math.round(r.getBoundingClientRect().height),
    );
    return {
      height: Math.round(head?.getBoundingClientRect().height ?? 0),
      rows,
      title: Math.round(
        document.querySelector<HTMLElement>('.input--title')?.getBoundingClientRect().width ?? 0,
      ),
    };
  });
  // 简体 1280 已审核笔记头条为 75px（主行 40 + 次行 35）；英文对齐同一结构且标题完整可读。
  expect(header.height).toBeLessThanOrEqual(76);
  expect(header.rows).toHaveLength(2);
  expect(header.rows[0]).toBeLessThanOrEqual(41);
  expect(header.rows[1]).toBeLessThanOrEqual(36);
  // 标题宽度随平台字体宽度浮动：macOS 约 109px，Linux 字体回退下 96px，均高于 80px 下限。
  expect(header.title).toBeGreaterThanOrEqual(90);
  await expectNoHorizontalOverflow(page, [
    '.editor',
    '.note-header',
    '.note-header__row--main',
    '.note-header__row--sub',
  ]);
  await expectControlsComplete(page, [
    '.note-header .button',
    '.note-header select',
    '.note-header .seg button',
  ]);
});

test('三语笔记头条控件字号一致（11px）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubBuiltinHost(page);
  await page.addInitScript(() => {
    window.localStorage.setItem('touchstone.onboarding', 'done');
    window.localStorage.setItem('touchstone.theme', 'light');
  });
  await page.goto('/');
  const cases = [
    { locale: 'zh-Hans', newLabel: '新建' },
    { locale: 'zh-Hant', newLabel: '新建' },
    { locale: 'en', newLabel: 'New' },
  ] as const;
  const sizesByLocale: Record<string, Record<string, string>> = {};
  for (const item of cases) {
    await page.evaluate((value) => {
      window.localStorage.setItem('touchstone.locale', value);
    }, item.locale);
    await page.reload();
    await expect(page.getByTestId('workspace-view')).toBeVisible();
    await page.getByRole('button', { name: item.newLabel, exact: true }).click();
    await expect(page.locator('.note-header')).toBeVisible();
    const sizes = await page.evaluate(() => {
      const size = (selector: string) => {
        const el = document.querySelector<HTMLElement>(selector);
        return el ? getComputedStyle(el).fontSize : '';
      };
      return {
        button: size('.note-header .button'),
        seg: size('.note-header .seg__btn'),
        status: size('.note-header .status-pill'),
        pill: size('.note-header .publish-pill'),
      };
    });
    expect(sizes, `${item.locale} 头条控件应统一 11px`).toEqual({
      button: '11px',
      seg: '11px',
      status: '11px',
      pill: '11px',
    });
    sizesByLocale[item.locale] = sizes;
  }
  expect(sizesByLocale['zh-Hans']).toEqual(sizesByLocale['zh-Hant']);
  expect(sizesByLocale['zh-Hans']).toEqual(sizesByLocale['en']);
});
