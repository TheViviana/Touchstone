import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SOURCE_PATH = '/tmp/touchstone-e2e/备份手册.md';
const SOURCE_BODY = '# 备份手册\n\n每周做一次全量备份，增量每日一次。\n';
/** 与 `publishedTitle()` 同格式：无标签导入落在「未分类」。 */
const DOC_TITLE = '砚/未分类/备份手册.md';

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
        if (url.endsWith('/v1/models')) {
          return json({ data: [{ id: 'e2e-chat' }] });
        }
        if (url.endsWith('/v1/chat/completions')) {
          return json({ model: 'e2e-chat', choices: [{ message: { content: 'pong' } }] });
        }
        if (url.endsWith('/ask')) {
          // 与真实桥同口径：`/ask` 走 SSE，先 sources 再 delta，最后 done 带引用与追踪号。
          const frames = [
            {
              type: 'sources',
              sources: [{ doc: docTitle, chunk_id: 'c1', section: '## 频率', rr_score: 0.9 }],
              trace_id: 'trace-e2e',
            },
            { type: 'delta', text: '每周' },
            { type: 'delta', text: '做一次全量备份。' },
            {
              type: 'done',
              answer: '每周做一次全量备份。',
              trace_id: 'trace-e2e',
              citations: [{ doc: docTitle, chunk_id: 'c1', section: '## 频率', rr_score: 0.9 }],
            },
          ]
            .map((frame) => `data: ${JSON.stringify(frame)}\n\n`)
            .join('');
          return new Response(frames, {
            status: 200,
            headers: { 'content-type': 'text/event-stream; charset=utf-8' },
          });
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

test('进入审核后刷新页面，待审核区不再出现该条目', async ({ page }) => {
  await stubPublishHost(page);
  await page.goto('/');

  await importMarkdown(page);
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

test('导入 → 审核 → 发布 → 重建/重载/无漂移/文档命中 → 撤回后 /docs 消失且原文仍在', async ({
  page,
}) => {
  await stubPublishHost(page);
  await page.goto('/');

  await importMarkdown(page);
  // 单条待审核时不再渲染选择列表，标题并入「覆盖报告」标题行。
  await expect(page.getByTestId('staging-title')).toContainText('备份手册', { timeout: 15_000 });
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

  // 已发布笔记的删除守卫：发布态以 publish-log 为准，直接删除被拒并给出可操作原因。
  await page.getByTestId('delete-note').click();
  await page.getByTestId('delete-confirm-yes').click();
  await expect(page.getByText('已发布笔记需先撤回发布再删除')).toBeVisible();
  await expect(page.getByTestId('note-row').filter({ hasText: '备份手册' })).toBeVisible();

  // 提问：切到独立对话视图，流式答案收尾后给出引用，点「打开笔记」回工作台。
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('备份怎么做？');
  await page.getByTestId('chat-send').click();
  const answer = page.getByTestId('chat-messages');
  await expect(answer).toContainText('每周做一次全量备份。', { timeout: 15_000 });
  await page.getByTestId('citation-chip').first().click();
  await expect(page.getByTestId('citation-inspector')).toContainText(DOC_TITLE);
  await page.getByTestId('citation-open').click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('备份手册');

  // 撤回：/docs 消失，发布状态变为已撤回，library 原文仍在编辑器里。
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
