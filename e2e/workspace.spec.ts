import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const ANSWER = '每周做一次全量备份，增量每日。';
/** 与 `publishedTitle()` 同格式：笔记无标签时落在「未分类」。 */
const LIVE_DOC = '砚/未分类/备份策略.md';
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
        if (url.endsWith('/health')) {
          return new Response(
            JSON.stringify({
              chunks: 2440,
              drift: false,
              chunks_file_fp: 'fp-e2e',
              loaded_fp: 'fp-e2e',
              strategy: 'bm25_first+vector_fallback',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url.endsWith('/docs')) {
          return new Response(JSON.stringify({ docs: [{ doc: 'kb-git' }] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url.endsWith('/search')) {
          return new Response(
            JSON.stringify({
              hits: [
                {
                  doc: 'kb-git',
                  chunk_id: 'c1',
                  text: 'git rebase 会把提交重新应用到新基点。',
                  score: 0.91,
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url.endsWith('/verify')) {
          return new Response(
            JSON.stringify({
              query: 'rebase',
              answer_len: 18,
              source_mode: 'search',
              hits_used: 1,
              mode: 'balanced',
              min_token_recall: 0.6,
              sentences: [
                {
                  idx: 1,
                  sentence: 'git rebase 会重写提交历史。',
                  traceable: true,
                  match: 'exact',
                  matched: { doc: 'kb-git', chunk_id: 'c1', rank: 1, score: 0.91 },
                },
              ],
              total_sentences: 1,
              traceable_count: 1,
              abstain_count: 0,
              skipped_boilerplate: 0,
              untraceable: [],
              coverage: 1,
              coverage_pct: 100,
              all_traceable: true,
              any_traceable: true,
              verdict: 'accept',
              refuse: false,
              refuse_reason: '',
              refuse_suggested_answer: '',
              message: '全部句子均可在命中资料原文中找到依据。',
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
  const items = inspector.getByTestId('citation-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(1)).toHaveAttribute('data-active', 'true');
  await expect(items.nth(1)).toContainText('历史文档，无对应笔记');
  await expect(items.nth(1).getByTestId('citation-open')).toHaveCount(0);
});

test('知识库视图：索引健康、文档列表、原文检索与答案校验', async ({ page }) => {
  await stubRag(page);
  await page.goto('/');
  await page.getByTestId('nav-knowledge').click();

  await expect(page.getByTestId('knowledge-status')).toContainText('2440');
  await expect(page.getByTestId('knowledge-docs')).toContainText('kb-git');

  await page.getByTestId('knowledge-search-input').fill('rebase');
  await page.getByTestId('knowledge-search-submit').click();
  await expect(page.getByTestId('knowledge-hit')).toContainText(
    'git rebase 会把提交重新应用到新基点。',
  );

  await page.getByTestId('knowledge-verify-answer').fill('git rebase 会重写提交历史。');
  await page.getByTestId('knowledge-verify-submit').click();
  await expect(page.getByTestId('knowledge-verify-result')).toContainText('判定：通过');
  await expect(page.getByTestId('knowledge-verify-sentence')).toContainText('kb-git#c1');
});
