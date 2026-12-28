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

test('打开文章后右栏显示七段文章关联，概念可写解释', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '发布记录', '发布正文。');
  await createNote(page, '运维手册', '# 概览\n\n**备份**流程见 [[发布记录]]。');

  const rail = page.getByRole('region', { name: '文章关联' });
  await expect(rail).toBeVisible();
  for (const name of [
    '双链',
    '二度关联',
    '标签',
    '文章简介',
    '主要概念',
    '未链接提及',
    '图谱分析',
  ]) {
    await expect(rail.getByRole('region', { name })).toBeVisible();
  }
  await expect(rail.getByText('指向 · 1')).toBeVisible();
  await expect(rail.locator('.graph__node')).toHaveCount(2);

  // 主要概念已改为全部手动添加：提交后新概念自动展开解释框，直接写解释。
  await rail.getByLabel('添加概念').fill('备份');
  await rail.getByRole('button', { name: '添加', exact: true }).click();
  await expect(rail.getByRole('button', { name: '概念 备份', exact: true })).toBeVisible();
  await rail.getByRole('textbox', { name: '备份 的解释' }).fill('每周一次全量');
  await expect(rail.getByRole('textbox', { name: '备份 的解释' })).toHaveValue('每周一次全量');
});

test('文章右侧点阵大纲按标题生成，阅读态可跳转', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '点阵大纲', '# 总览\n\n第一段。\n\n## 部署\n\n第二段。');
  await page.getByRole('button', { name: '阅读模式' }).click();

  const zone = page.locator('.read-main .outline-zone');
  await expect(zone).toBeAttached();
  await zone.hover();
  // hover 后等点阵轨道展开并完成 opacity 过渡，避免点到仍处 pointer-events:none 的点。
  const rail = zone.locator('.outline-rail');
  await expect(rail).toHaveAttribute('data-visible', 'true');
  await expect(rail).toHaveCSS('opacity', '1');
  await expect(zone.locator('.outline-dot')).toHaveCount(2);

  const deploy = zone.getByRole('button', { name: '二级标题：部署' });
  await expect(deploy).toBeVisible();
  await deploy.click();
  await expect(deploy).toHaveAttribute('data-active', 'true');
});

test('联网翻译逐段显示带外框的译文卡片，可关闭恢复原文', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'touchstone.translate.settings.v1',
      JSON.stringify({ mode: 'online', targetLang: '中文' }),
    );
  });
  const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  await page.route('https://translate.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers,
      body: JSON.stringify([[['谷歌译文', '', null, null, 1]], null, 'en']),
    }),
  );
  await page.route('https://api.mymemory.translated.net/**', (route) =>
    route.fulfill({
      status: 200,
      headers,
      body: JSON.stringify({ responseStatus: 200, responseData: { translatedText: '备选译文' } }),
    }),
  );

  await page.goto('/');
  await createNote(page, '翻译验证', '# 备份\n\n每周一次。');
  await page.getByRole('button', { name: '翻译正文' }).click();

  await expect(page.getByLabel('阅读视图')).toBeVisible();
  await expect(page.locator('.read-main .md-translation')).toHaveCount(2);
  await expect(page.locator('.read-main .md-translation').first()).toContainText('谷歌译文');

  await page.getByRole('button', { name: '关闭译文' }).click();
  await expect(page.locator('.md-translation')).toHaveCount(0);
});

test('公式渲染为 KaTeX，缺失图片给出占位而不是空白', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '公式与图片', '能量 $E=mc^2$ 成立。\n\n![](attachments/missing.png)');
  await page.getByRole('button', { name: '阅读模式' }).click();

  const main = page.getByLabel('阅读视图');
  await expect(main.locator('.katex').first()).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/图片未找到/)).toBeVisible();
});

test('双链可跳转，再次点击或返回按钮都能原路退回', async ({ page }) => {
  await page.goto('/');
  await createNote(page, '发布记录', '发布正文。');
  await createNote(page, '运维手册', '发布流程见 [[发布记录]]。');

  const rail = page.getByRole('region', { name: '文章关联' });
  await rail.getByRole('button', { name: '发布记录', exact: true }).click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('发布记录');
  await expect(rail.getByText('来自 · 1')).toBeVisible();

  await rail.getByRole('button', { name: '返回上一篇' }).click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('运维手册');

  await rail.getByRole('button', { name: '发布记录', exact: true }).click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('发布记录');

  // 再次点击指向返回栈顶的笔记：原路退回，而不是继续压栈。
  await rail
    .getByRole('region', { name: '双链' })
    .getByRole('button', { name: /运维手册/ })
    .click();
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
