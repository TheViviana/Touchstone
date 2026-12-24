import { expect, test } from '@playwright/test';

test('新建、编辑、保存并渲染表格', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('还没有笔记，点「新建」开始。')).toBeVisible();

  await page.getByRole('button', { name: '新建', exact: true }).click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('未命名笔记');

  await page.getByLabel('笔记标题').fill('备份策略');
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(
    '| 项目 | 频率 |\n| --- | --- |\n| 全量 | 每周 |\n| 增量 | 每日 |',
  );
  await page.keyboard.press('ControlOrMeta+S');

  await expect(page.getByText('已保存')).toBeVisible();
  // 工具栏（标题、视图切换、保存与笔记工具）不得横向溢出编辑卡，避免按钮被裁掉。
  expect(
    await page
      .locator('.editor')
      .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
  ).toBe(true);
  await page.getByRole('button', { name: '阅读模式' }).click();
  await expect(page.getByRole('cell', { name: '每周' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '每日' })).toBeVisible();
});

test('自动保存与结论统计联动', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByLabel('笔记标题').fill('自动保存验证');

  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('自动保存正文');

  const meta = page.locator('.editor-meta');
  await expect(meta).toHaveText('未保存 · 将自动保存');
  await expect(meta).toHaveText('已保存', { timeout: 5000 });

  await page.getByRole('button', { name: '支持', exact: true }).click();
  await expect(page.getByTestId('stat-verified')).toHaveText('1 已验证');
  await expect(page.getByTestId('stat-open')).toHaveText('0 待验证');
});

test('搜索过滤笔记列表', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByLabel('笔记标题').fill('唯一标题');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByText('已保存')).toBeVisible();

  await page.getByLabel('搜索笔记').fill('不存在');
  await expect(page.getByText('没有匹配的笔记。')).toBeVisible();
});
