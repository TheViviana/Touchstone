import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const ANSWER = '每周做一次全量备份，增量每日。';
/** 与 `publishedTitle()` 同格式：笔记无标签时落在「未分类」。 */
const LIVE_DOC = '金石/未分类/备份策略.md';
const OLD_DOC = '历史文档/旧笔记.md';

/**
 * 假宿主：只拦 RAG2 的 `/ask`，其余请求放行。
 * 与真实桥同口径返回 SSE——先 delta 再 done；两条引用一条能回跳，一条是历史文档。
 */
async function stubRag(page: Page) {
  await page.addInitScript(
    ({ answer, liveDoc, oldDoc }) => {
      const original = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith('/ask')) {
          const frames = [
            { type: 'delta', text: answer.slice(0, 5) },
            { type: 'delta', text: answer.slice(5) },
            {
              type: 'done',
              answer,
              trace_id: 'trace-e2e',
              citations: [
                {
                  doc: liveDoc,
                  chunk_id: 'c1',
                  text: '每周全量备份',
                  section: '## 频率',
                  rr_score: 0.82,
                },
                { doc: oldDoc, chunk_id: 'c2' },
              ],
            },
          ]
            .map((frame) => `data: ${JSON.stringify(frame)}\n\n`)
            .join('');
          return new Response(frames, {
            status: 200,
            headers: { 'content-type': 'text/event-stream; charset=utf-8' },
          });
        }
        return original(input, init);
      };
    },
    { answer: ANSWER, liveDoc: LIVE_DOC, oldDoc: OLD_DOC },
  );
}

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

test('对话视图：流式回答、引用检查器、回跳工作台与历史文档标注', async ({ page }) => {
  await stubRag(page);
  await page.goto('/');
  await createNote(page, '备份策略', '# 备份\n\n每周全量备份，增量每日。');

  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('备份怎么做');
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-messages')).toContainText(ANSWER, { timeout: 15_000 });

  await page.getByTestId('citation-chip').first().click();
  const inspector = page.getByTestId('citation-inspector');
  await expect(inspector).toContainText(LIVE_DOC);
  await expect(inspector).toContainText('## 频率');
  await expect(inspector).toContainText('0.820');
  await expect(inspector).toContainText('每周全量备份');
  await page.getByTestId('citation-open').click();

  await expect(page.getByLabel('笔记标题')).toHaveValue('备份策略');

  await page.getByTestId('nav-chat').click();
  await page.getByTestId('citation-chip').nth(1).click();
  await expect(inspector).toContainText('历史文档，无对应笔记');
  await expect(inspector.getByTestId('citation-open')).toHaveCount(0);
});
