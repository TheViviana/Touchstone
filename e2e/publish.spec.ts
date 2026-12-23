import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SOURCE_PATH = '/tmp/touchstone-e2e/备份手册.md';
const SOURCE_BODY = '# 备份手册\n\n每周做一次全量备份，增量每日一次。\n';
/** 与 `publishedTitle()` 同格式：无标签导入落在「未分类」。 */
const DOC_TITLE = '金石/未分类/备份手册.md';

/**
 * 假宿主（R16）：只拦截发布链路用到的桥与 oMLX 端点，其余请求放行。
 * - `/health` 恒无漂移；`/reload` 计数决定 `/docs` 是否还包含该文档；
 * - oMLX 探活回 200；发布后的文件写入走浏览器内存存储，不触碰生产目录与 8010。
 */
async function stubPublishHost(page: Page) {
  await page.addInitScript(
    ({ docTitle, sourcePath, body }) => {
      const holder = window as unknown as { __TOUCHSTONE_SOURCES__?: Record<string, string> };
      holder.__TOUCHSTONE_SOURCES__ = { [sourcePath]: body };

      let reloads = 0;
      const json = (value: unknown) =>
        new Response(JSON.stringify(value), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      const original = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith('/v1/chat/completions')) {
          return json({ model: 'e2e', choices: [{ message: { content: 'pong' } }] });
        }
        if (url.endsWith('/health')) {
          return json({ chunks: 1, drift: false, chunks_file_fp: 'fp-e2e', loaded_fp: 'fp-e2e' });
        }
        if (url.endsWith('/reload')) {
          reloads += 1;
          return json({ reloaded: true, loaded_fp: 'fp-e2e' });
        }
        if (url.endsWith('/docs')) {
          // 发布后（第 1 次 reload）文档命中；撤回后（第 2 次）消失。
          return json({ docs: reloads === 1 ? [{ doc: docTitle, chunks: 1 }] : [] });
        }
        return original(input, init);
      };
    },
    { docTitle: DOC_TITLE, sourcePath: SOURCE_PATH, body: SOURCE_BODY },
  );
}

/** 浏览器预览里没有真实文件路径：构造带 path 的 File 并派发原生 drop 事件。 */
async function importMarkdown(page: Page) {
  await page.evaluate((sourcePath) => {
    const zone = document.querySelector('[data-testid="import-dropzone"]');
    if (!zone) throw new Error('找不到导入拖放区');
    const data = new DataTransfer();
    const file = new File(['# 备份手册\n'], '备份手册.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'path', { value: sourcePath });
    data.items.add(file);
    zone.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  }, SOURCE_PATH);
}

test('导入 → 审核 → 发布 → 重建/重载/无漂移/文档命中 → 撤回后 /docs 消失且原文仍在', async ({
  page,
}) => {
  await stubPublishHost(page);
  await page.goto('/');

  await importMarkdown(page);
  const staged = page.getByTestId('staging-item');
  await expect(staged).toContainText('备份手册', { timeout: 15_000 });
  await staged.click();
  await expect(page.getByTestId('coverage-verdict')).toContainText('通过');
  await page.getByRole('button', { name: '进入审核' }).click();

  const row = page.getByTestId('note-row').filter({ hasText: '备份手册' });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();

  // 发布：界面依次给出重建、重载、drift 与文档命中。
  await page.getByTestId('publish-action').click();
  const published = page.getByTestId('publish-success');
  await expect(published).toContainText('发布成功', { timeout: 15_000 });
  await expect(published).toContainText('重建完成（退出码 0）');
  await expect(published).toContainText('重载完成');
  await expect(published).toContainText('drift=false');
  await expect(published).toContainText('文档命中 /docs');
  await expect(page.getByTestId('publish-status')).toContainText(`已发布（${DOC_TITLE}）`);
  await expect(page.getByTestId('note-publish').filter({ hasText: 'RAG 已发布' })).toBeVisible();

  // 撤回：/docs 消失，发布状态变为已撤回，library 原文仍在编辑器里。
  await page.getByTestId('withdraw-action').click();
  const withdrawn = page.getByTestId('publish-success');
  await expect(withdrawn).toContainText('撤回成功', { timeout: 15_000 });
  await expect(withdrawn).toContainText('已确认移出 /docs');
  await expect(page.getByTestId('publish-status')).toContainText('已撤回');
  await expect(page.getByTestId('note-publish').filter({ hasText: 'RAG 已撤回' })).toBeVisible();
  await expect(page.locator('.cm-content')).toContainText('每周做一次全量备份');
});
