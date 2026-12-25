import { expect, test } from '@playwright/test';
import { dropMarkdown, stubBuiltinHost } from './builtin-host';

const SOURCE_PATH = '/tmp/touchstone-e2e/备份手册.md';
const SOURCE_BODY = '# 备份手册\n\n每周做一次全量备份，增量每日一次。\n';
/** 与 `publishedTitle()` 同格式：无标签导入落在「未分类」。 */
const DOC_TITLE = '砚/未分类/备份手册.md';

test('进入审核后刷新页面，待审核区不再出现该条目', async ({ page }) => {
  await stubBuiltinHost(page, { sources: { [SOURCE_PATH]: SOURCE_BODY } });
  await page.goto('/');

  await dropMarkdown(page, { path: SOURCE_PATH, name: '备份手册.md', body: SOURCE_BODY });
  await expect(page.getByTestId('staging-title')).toContainText('备份手册', { timeout: 15_000 });
  await page.getByRole('button', { name: '进入审核' }).click();
  await expect(page.getByTestId('note-row').filter({ hasText: '备份手册' })).toBeVisible({
    timeout: 10_000,
  });

  // 浏览器预览的 library / staging 都是内存仓库，刷新会重建：这里验证「进入审核后暂存区
  // 不再出现该条目」的界面路径；暂存稿真正被移出由 staging-service 与 import-store 单测守住。
  await page.reload();

  await expect(page.getByTestId('staging-title')).toHaveCount(0);
  await expect(page.getByText('选择或拖入文件后，转换结果与覆盖报告会出现在这里。')).toBeVisible();
});

test('导入 → 审核 → 发布 → 重建/重载/无漂移/文档命中 → 提问引用回跳 → 撤回后移出索引且原文仍在', async ({
  page,
}) => {
  await stubBuiltinHost(page, {
    sources: { [SOURCE_PATH]: SOURCE_BODY },
    answer: '每周做一次全量备份。',
  });
  await page.goto('/');

  await dropMarkdown(page, { path: SOURCE_PATH, name: '备份手册.md', body: SOURCE_BODY });
  // 单条待审核时不再渲染选择列表，标题并入「覆盖报告」标题行。
  await expect(page.getByTestId('staging-title')).toContainText('备份手册', { timeout: 15_000 });
  await expect(page.getByTestId('coverage-verdict')).toContainText('通过');
  await page.getByRole('button', { name: '进入审核' }).click();

  const row = page.getByTestId('note-row').filter({ hasText: '备份手册' });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();

  // 发布：内置 RAG 走真实的内存索引重建、重载与校验，界面依次给出重建、重载、drift 与文档命中。
  await page.getByTestId('publish-action').click();
  const published = page.getByTestId('publish-success');
  await expect(published).toContainText('发布成功', { timeout: 15_000 });
  await expect(published).toContainText('重建完成（退出码 0）');
  await expect(published).toContainText('重载完成');
  await expect(published).toContainText('drift=false');
  await expect(published).toContainText('文档命中 /docs');
  await expect(page.getByTestId('publish-status')).toContainText(`已发布（${DOC_TITLE}）`);
  await expect(page.getByTestId('note-publish').filter({ hasText: 'RAG 已发布' })).toBeVisible();

  // 已发布笔记的删除确认：明确提示会先自动撤回发布，取消则保留笔记继续后续流程。
  await page.getByTestId('delete-note').click();
  await expect(page.getByTestId('delete-confirm')).toContainText('先自动撤回发布');
  await expect(page.getByTestId('delete-confirm-yes')).toHaveText('撤回并删除');
  await page.getByTestId('delete-confirm').getByRole('button', { name: '取消' }).click();
  await expect(page.getByTestId('delete-confirm')).toHaveCount(0);
  await expect(page.getByTestId('note-row').filter({ hasText: '备份手册' })).toBeVisible();

  // 提问：内置引擎经 `/v1/embeddings` 检索 + `/v1/chat/completions` 流式回答，点引用打开原文。
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('备份怎么做？');
  await page.getByTestId('chat-send').click();
  const answer = page.getByTestId('chat-messages');
  await expect(answer).toContainText('每周做一次全量备份。', { timeout: 15_000 });
  await page.getByTestId('citation-chip').first().click();
  await expect(page.getByTestId('citation-inspector')).toContainText(DOC_TITLE);
  await page.getByTestId('citation-open').click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('备份手册');

  // 撤回：文档移出索引，发布状态变为已撤回，library 原文仍在编辑器里。
  await page.getByTestId('withdraw-action').click();
  const withdrawn = page.getByTestId('publish-success');
  await expect(withdrawn).toContainText('撤回成功', { timeout: 15_000 });
  await expect(withdrawn).toContainText('已确认移出 /docs');
  await expect(page.getByTestId('publish-status')).toContainText('已撤回');
  await expect(page.getByTestId('note-publish').filter({ hasText: 'RAG 已撤回' })).toBeVisible();
  await expect(page.locator('.cm-content')).toContainText('每周做一次全量备份');

  // 撤回后不再被发布态拦截：真实装配下可以删除。
  await page.getByTestId('delete-note').click();
  await page.getByTestId('delete-confirm-yes').click();
  await expect(page.getByTestId('note-row')).toHaveCount(0);
});
