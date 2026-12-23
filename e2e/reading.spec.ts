import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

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

test('大纲随标题生成，点击后滚动并高亮当前章节', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '备份手册', '# 备份\n\n## 全量\n\n每周一次。\n\n## 增量\n\n每日一次。');

  const outline = page.getByRole('navigation', { name: '文档大纲' });
  await expect(outline.getByRole('button', { name: '全量' })).toBeVisible();
  await expect(outline.getByRole('button', { name: '增量' })).toBeVisible();

  await outline.getByRole('button', { name: '增量' }).click();
  await expect(outline.getByRole('button', { name: '增量' })).toHaveClass(/outline__item--active/);
});

test('公式渲染为 KaTeX，缺失图片给出占位而不是空白', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '公式与图片', '能量 $E=mc^2$ 成立。\n\n![](attachments/missing.png)');

  const rail = page.locator('.rail');
  await expect(rail.locator('.katex').first()).toBeVisible({ timeout: 10_000 });
  await expect(rail.getByText(/图片未找到/)).toBeVisible();
});

test('双链可跳转，目标笔记列出反向链接并可回跳', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '发布记录', '发布正文。');
  await createNote(page, '运维手册', '发布流程见 [[发布记录]]。');

  await page.locator('.rail .md-wiki').first().click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('发布记录');

  const backlinks = page.getByRole('region', { name: '反向链接' });
  await expect(backlinks.getByText('反向链接 · 1')).toBeVisible();
  await backlinks.getByRole('button', { name: /运维手册/ }).click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('运维手册');
});

test('命令面板可搜索并执行命令', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '面板验证', '正文。');

  // 顶栏右上角按钮与 ⌘K 打开同一个面板。
  await page.getByTestId('open-palette').click();
  const palette = page.getByRole('dialog', { name: '命令面板' });
  await expect(palette).toBeVisible();

  await palette.getByRole('textbox', { name: '命令' }).fill('新建');
  await palette.getByRole('option', { name: /新建笔记/ }).click();

  await expect(palette).toBeHidden();
  await expect(page.getByLabel('笔记标题')).toHaveValue('未命名笔记');
});
