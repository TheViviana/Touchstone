import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const ANSWER = '每周做一次全量备份，增量每日。';
/** 与 `publishedTitle()` 同格式：笔记无标签时落在「未分类」。 */
const LIVE_DOC = '金石/未分类/备份策略.md';
const OLD_DOC = '历史文档/旧笔记.md';

/**
 * 假宿主：只拦 RAG2 的 `/ask`，其余请求放行。
 * 假桥返回两条引用——一条能回跳到当前笔记，一条是没有对应笔记的历史文档。
 */
async function stubRag(page: Page) {
  await page.addInitScript(
    ({ answer, liveDoc, oldDoc }) => {
      const original = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith('/ask')) {
          return new Response(
            JSON.stringify({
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
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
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

test('提问、引用回跳与历史文档标注', async ({ page }) => {
  await stubRag(page);
  await page.goto('/');
  await createNote(page, '备份策略', '# 备份\n\n每周全量备份，增量每日。');

  await page.getByLabel('向知识库提问').fill('备份怎么做');
  await page.getByRole('button', { name: '提问' }).click();
  await expect(page.getByTestId('ask-answer')).toContainText(ANSWER);

  const live = page.getByTestId('citation-card').first();
  await expect(live).toContainText('片段已在正文中定位');
  await expect(live).toContainText('章节 ## 频率');
  await expect(live).toContainText('相关度 0.82');
  await live.getByRole('button', { name: '打开笔记' }).click();
  await expect(page.getByLabel('笔记标题')).toHaveValue('备份策略');
  await expect(page.getByText('已打开引用笔记')).toBeVisible();

  const historical = page.getByTestId('citation-card').nth(1);
  await expect(historical).toContainText('历史文档，无对应笔记');
  await expect(historical).toContainText('相关度 —');
  await expect(historical.getByRole('button', { name: '打开笔记' })).toHaveCount(0);
});
