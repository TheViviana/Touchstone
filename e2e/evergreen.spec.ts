import { expect, test } from '@playwright/test';
import { stubBuiltinHost } from './builtin-host';

const DOC_TITLE = '砚/未分类/常青手册.md';

test('常青 Markdown 闭环：新建→审核→同步→更新后命中新事实→重建失败旧索引仍可用', async ({
  page,
}) => {
  await stubBuiltinHost(page, {
    answer: '未找到相关事实。',
    answerRules: [
      { contains: '当前值 100', answer: '当前值是 100。' },
      { contains: '当前值 99', answer: '当前值是 99。' },
      { contains: '当前值 42', answer: '当前值是 42。' },
    ],
    embeddingFailureMarker: '777',
  });
  await page.goto('/');

  // 新建 Markdown 笔记并保存。
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByLabel('笔记标题').fill('常青手册');
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('当前值 42。');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByText('已保存')).toBeVisible();

  // 手写笔记进入审核：勾选保真基线 → 进入审核 → 待审核同步状态。
  await page.getByRole('checkbox', { name: '我已核对保真基线' }).check();
  await page.getByTestId('enter-review').click();
  await expect(page.getByTestId('note-row').filter({ hasText: '常青手册' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId('sync-status')).toHaveAttribute(
    'data-sync-state',
    'pending-review',
  );

  // 一键保存并更新知识库：发布成功 → 已同步。
  await page.getByTestId('sync-action').click();
  await expect(page.getByTestId('publish-success')).toContainText('发布成功', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('publish-status')).toContainText(`已发布（${DOC_TITLE}）`);
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-sync-state', 'synced');

  // 提问命中旧事实。
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('当前值是多少？');
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-answer').last()).toContainText('当前值是 42。', {
    timeout: 15_000,
  });

  // 修改关键事实：出现「已过期」与「内容已修改，知识库仍是旧版」。
  await page.getByTestId('nav-workspace').click();
  const row = page.getByTestId('note-row').filter({ hasText: '常青手册' });
  await row.click();
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('当前值 99。');
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-sync-state', 'stale', {
    timeout: 10_000,
  });
  await expect(page.getByTestId('sync-hint')).toContainText('内容已修改，知识库仍是旧版');

  // 一键更新后提问命中新事实，旧事实不再出现在新回答里。
  await page.getByTestId('sync-action').click();
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-sync-state', 'synced', {
    timeout: 15_000,
  });
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('当前值是多少？');
  await page.getByTestId('chat-send').click();
  const updatedAnswer = page.getByTestId('chat-answer').last();
  await expect(updatedAnswer).toContainText('当前值是 99。', { timeout: 15_000 });
  await expect(updatedAnswer).not.toContainText('42');

  // 模拟嵌入/重建失败：同步失败但旧索引仍可用，回答仍是 99 而不是未成功写入的 777。
  await page.getByTestId('nav-workspace').click();
  await row.click();
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('当前值 777。');
  await page.getByTestId('sync-action').click();
  await expect(page.getByTestId('publish-error')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-sync-state', 'failed');
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('当前值是多少？');
  await page.getByTestId('chat-send').click();
  const failedAnswer = page.getByTestId('chat-answer').last();
  await expect(failedAnswer).toContainText('当前值是 99。', { timeout: 15_000 });
  await expect(failedAnswer).not.toContainText('777');

  // 去掉触发失败的标记后重试：更新成功，回答命中 100。
  await page.getByTestId('nav-workspace').click();
  await row.click();
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('当前值 100。');
  await page.getByTestId('sync-action').click();
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-sync-state', 'synced', {
    timeout: 15_000,
  });
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('当前值是多少？');
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-answer').last()).toContainText('当前值是 100。', {
    timeout: 15_000,
  });
});
