import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const DEFAULT_E2E_ANSWER = '每周做一次全量备份，增量每日。';

export interface BuiltinHostOptions {
  sources?: Record<string, string>;
  answer?: string;
  models?: string[];
}

/**
 * 内置 RAG 的浏览器假宿主：只拦模型侧端点，不触碰真实 8000/8010。
 * - `/v1/models`：返回可用模型，供 oMLX 探活与默认模型解析；
 * - `/v1/embeddings`：按字符哈希生成稳定向量，让索引重建与检索有可比较的相似度；
 * - `/v1/chat/completions`：按 `stream` 返回 OpenAI 兼容 SSE 或 JSON。
 * 其余请求继续走原 fetch，便于暴露未预期的真实网络调用。
 */
export async function stubBuiltinHost(page: Page, options: BuiltinHostOptions = {}): Promise<void> {
  await page.addInitScript(
    ({ sources, answer, models }) => {
      const holder = window as unknown as { __TOUCHSTONE_SOURCES__?: Record<string, string> };
      holder.__TOUCHSTONE_SOURCES__ = { ...(holder.__TOUCHSTONE_SOURCES__ ?? {}), ...sources };

      const json = (value: unknown, status = 200): Response =>
        new Response(JSON.stringify(value), {
          status,
          headers: { 'content-type': 'application/json' },
        });

      const vectorFor = (text: string): number[] => {
        const vector = Array.from({ length: 16 }, () => 0);
        for (const char of text) {
          const code = char.codePointAt(0) ?? 0;
          vector[code % vector.length] += 1;
        }
        if (vector.every((value) => value === 0)) vector[0] = 1;
        return vector;
      };

      const original = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith('/v1/models') || url.endsWith('/models')) {
          return json({ data: models.map((id) => ({ id })) });
        }
        if (url.endsWith('/v1/embeddings') || url.endsWith('/embeddings')) {
          let payload: { model?: string; input?: unknown } = {};
          try {
            payload = JSON.parse(String(init?.body ?? '{}')) as typeof payload;
          } catch {
            return json({ error: 'invalid embeddings payload' }, 400);
          }
          const raw = payload.input;
          const texts = Array.isArray(raw) ? raw.map((item) => String(item)) : [String(raw ?? '')];
          return json({
            object: 'list',
            model: payload.model ?? 'e2e-embed',
            data: texts.map((text, index) => ({ index, embedding: vectorFor(text) })),
          });
        }
        if (url.endsWith('/v1/chat/completions') || url.endsWith('/chat/completions')) {
          let payload: { model?: string; stream?: boolean } = {};
          try {
            payload = JSON.parse(String(init?.body ?? '{}')) as typeof payload;
          } catch {
            return json({ error: 'invalid chat payload' }, 400);
          }
          const model = payload.model ?? models[0] ?? 'e2e-chat';
          if (payload.stream !== true) {
            return json({ model, choices: [{ message: { content: answer } }] });
          }
          const head = answer.slice(0, 5);
          const tail = answer.slice(5);
          const chunks = [head, ...(tail === '' ? [] : [tail])].filter((text) => text !== '');
          const frames = chunks
            .map(
              (text) =>
                `data: ${JSON.stringify({ model, choices: [{ delta: { content: text } }] })}\n\n`,
            )
            .join('');
          return new Response(`${frames}data: [DONE]\n\n`, {
            status: 200,
            headers: { 'content-type': 'text/event-stream; charset=utf-8' },
          });
        }
        return original(input, init);
      };
    },
    {
      sources: options.sources ?? {},
      answer: options.answer ?? DEFAULT_E2E_ANSWER,
      models: options.models ?? ['e2e-chat'],
    },
  );
}

/** 浏览器预览里没有真实文件路径：构造带 path 的 File 并派发原生 drop 事件。 */
export async function dropMarkdown(
  page: Page,
  input: { path: string; name: string; body: string },
): Promise<void> {
  await page.evaluate(({ path, name, body }) => {
    const zone = document.querySelector('[data-testid="import-dropzone"]');
    if (!zone) throw new Error('找不到导入拖放区');
    const data = new DataTransfer();
    const file = new File([body], name, { type: 'text/markdown' });
    Object.defineProperty(file, 'path', { value: path });
    data.items.add(file);
    zone.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  }, input);
}

/** 走真实的「拖入 → 进入审核」路径，把一篇 Markdown 提升成可发布笔记并选中。 */
export async function importReviewedNote(
  page: Page,
  input: { path: string; name: string; title: string; body: string },
): Promise<void> {
  await dropMarkdown(page, input);
  await expect(page.getByTestId('staging-title')).toContainText(input.title, { timeout: 15_000 });
  await page.getByRole('button', { name: '进入审核' }).click();
  const row = page.getByTestId('note-row').filter({ hasText: input.title });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();
}
