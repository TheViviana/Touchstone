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
          return new Response(
            JSON.stringify({
              docs: [{ doc: 'kb-git' }, { doc: '课程/网络/传输.md' }, { doc: '零散.md' }],
            }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          );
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

  const inspector = page.getByTestId('citation-inspector');
  const items = inspector.getByTestId('citation-item');
  const chips = page.getByTestId('citation-chip');
  // 回答完成后右侧列出全部引用但不默认高亮；底部只显示文档图标，不显示数字。
  await expect(items).toHaveCount(2);
  await expect(items.first()).toHaveAttribute('data-active', 'false');
  await expect(chips.first()).toHaveText('');

  await chips.first().click();
  await expect(items.first()).toHaveAttribute('data-active', 'true');
  await expect(inspector).toContainText(LIVE_DOC);
  await expect(inspector).toContainText('## 频率');
  await expect(inspector).toContainText('0.820');
  await expect(inspector).toContainText('每周全量备份');
  await page.getByTestId('citation-open').click();

  await expect(page.getByLabel('笔记标题')).toHaveValue('备份策略');

  await page.getByTestId('nav-chat').click();
  await chips.nth(1).click();
  await expect(items.nth(1)).toHaveAttribute('data-active', 'true');
  await expect(items.nth(1)).toContainText('历史文档，无对应笔记');
  await expect(items.nth(1).getByTestId('citation-open')).toHaveCount(0);

  // 点击消息区空白清除高亮，直到再次点击引用才恢复定位。
  await page.getByTestId('chat-messages').click({ position: { x: 4, y: 4 } });
  await expect(items.nth(1)).toHaveAttribute('data-active', 'false');
  await chips.first().click();
  await expect(items.first()).toHaveAttribute('data-active', 'true');

  // 自定义对话分组：新建文件夹并把问答标题拖进去。
  await page.getByTestId('chat-new-group').click();
  await page.getByLabel('分组名称').fill('运维');
  await page.getByTestId('chat-group-create-submit').click();
  await expect(page.getByTestId('chat-folder')).toContainText('运维');
  await page.dragAndDrop('[data-testid="chat-session-item"]', '[data-testid="chat-folder"]');
  await expect(page.getByTestId('chat-folder').getByTestId('chat-session')).toHaveCount(1);
});

test('知识库视图：索引健康、文档列表、原文检索与答案校验', async ({ page }) => {
  await stubRag(page);
  await page.goto('/');
  await page.getByTestId('nav-knowledge').click();

  await expect(page.getByTestId('knowledge-status')).toContainText('2440');
  await expect(page.getByTestId('knowledge-docs')).toContainText('kb-git');
  await expect(page.getByTestId('knowledge-doc-group-name')).toHaveText(['未标记', '网络']);
  await expect(page.getByTestId('knowledge-doc-group-count')).toHaveText(['2 篇', '1 篇']);
  await expect(page.getByTestId('knowledge-doc')).toHaveCount(3);

  await page.getByLabel('搜索已索引文档').fill('传输');
  await expect(page.getByTestId('knowledge-doc')).toHaveCount(1);
  await expect(page.getByTestId('knowledge-docs')).toContainText('匹配 1 篇');
  await page.getByLabel('搜索已索引文档').fill('');
  await expect(page.getByTestId('knowledge-doc')).toHaveCount(3);

  await page.getByTestId('settings-shortcut-rag').click();
  await page.getByLabel('目录自动标签').selectOption('full');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('knowledge-doc-group-name')).toHaveText(['未标记', '课程/网络']);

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

test('最近任务浮层位于主体上层，不被工作区遮挡', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('最近任务').click();
  const popover = page.getByRole('dialog', { name: '最近任务' });
  await expect(popover).toBeVisible();
  const box = await popover.boundingBox();
  expect(box).not.toBeNull();
  const topmost = await page.evaluate(
    ({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      return element?.closest('[role="dialog"]')?.getAttribute('aria-label') ?? null;
    },
    { x: (box?.x ?? 0) + 24, y: (box?.y ?? 0) + 24 },
  );
  expect(topmost).toBe('最近任务');
});

test('液态玻璃开启后窗口与卡片透色，设置弹窗不被窗口裁剪', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('touchstone.material', 'on'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-material', 'on');
  await expect(page.locator('.liquid-backdrop')).toBeVisible();
  const styles = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = getComputedStyle(element);
      const after = getComputedStyle(element, '::after');
      return {
        bg: style.backgroundColor,
        image: style.backgroundImage,
        backdrop: style.backdropFilter,
        radius: style.borderRadius,
        afterContent: after.content,
        afterImage: after.backgroundImage,
      };
    };
    const root = getComputedStyle(document.documentElement);
    return {
      sidebar: read('.sidebar'),
      editor: read('.editor'),
      card: read('.stat'),
      backdrop: getComputedStyle(document.querySelector('.fluid-backdrop') as Element).filter,
      radius: root.getPropertyValue('--r-card').trim(),
      gap: root.getPropertyValue('--gap').trim(),
    };
  });
  expect(styles.sidebar?.image).toContain('gradient');
  expect(styles.editor?.image).toContain('gradient');
  expect(styles.card?.image).toContain('gradient');
  expect(styles.sidebar?.bg).toMatch(/\/\s*0?\.\d+\)/);
  expect(styles.backdrop).toContain('blur(1px)');
  expect(styles.radius).toBe('20px');
  expect(styles.gap).toBe('8px');
  expect(styles.sidebar?.radius).toBe('20px');
  expect(styles.sidebar?.backdrop).toContain('blur(28px)');
  expect(styles.editor?.backdrop).toContain('blur(28px)');
  expect(styles.card?.backdrop).toContain('blur(10px)');
  expect(styles.sidebar?.afterContent).not.toBe('none');
  expect(styles.sidebar?.afterImage).toContain('gradient');

  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByTestId('settings-dialog');
  await expect(dialog).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.querySelector('[data-testid="settings-overlay"]')?.parentElement === document.body,
    ),
  ).toBe(true);
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.width ?? 0).toBeGreaterThan(600);
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  const topmostDialog = await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('[data-testid="settings-dialog"]') !== null,
    { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 },
  );
  expect(topmostDialog).toBe(true);
});
