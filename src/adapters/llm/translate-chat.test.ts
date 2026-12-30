import { expect, test, vi } from 'vitest';
import { createTranslateChat } from './translate-chat';

function sse(texts: readonly string[]): Response {
  const body = texts
    .map((text) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n`)
    .join('\n')
    .concat('data: [DONE]\n');
  return new Response(body, { status: 200 });
}

test('单段翻译把增量拼接成译文并回调每次增量', async () => {
  const increments: string[] = [];
  const chat = createTranslateChat({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => sse(['你', '好', '世界']),
  });
  await expect(
    chat.translate('Hello world', '中文', { onDelta: (text) => increments.push(text) }),
  ).resolves.toBe('你好世界');
  expect(increments).toEqual(['你', '好', '世界']);
});

test('请求体包含目标语言提示词与模型', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return sse(['译文']);
  });
  const chat = createTranslateChat({ baseUrl: 'http://127.0.0.1:1', model: 'm1', fetch });
  await chat.translate('Hello', '日文', { onDelta: () => undefined });
  const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);
  expect(body.model).toBe('m1');
  expect(body.stream).toBe(true);
  expect(body.messages[0].content).toContain('翻译为日文');
  expect(body.messages[0].content).toContain('Hello');
});

test('locale=en 用英文提示词模板，目标语言仍由 targetLang 决定且不追加界面输出语言指令', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return sse(['译文']);
  });
  const chat = createTranslateChat({ baseUrl: 'http://127.0.0.1:1', model: 'm1', fetch });
  await chat.translate('Hello', '日文', { onDelta: () => undefined, locale: 'en' });
  const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);
  expect(body.messages[0].content).toContain('into 日文');
  expect(body.messages[0].content).toContain('Hello');
  expect(body.messages[0].content).not.toContain('Respond in English.');

  await chat.translate('Hello', '中文', { onDelta: () => undefined, locale: 'zh-Hant' });
  const hantBody = JSON.parse(fetch.mock.calls[1]?.[1]?.body as string);
  expect(hantBody.messages[0].content).toContain('將下面的內容翻譯為中文');
  expect(hantBody.messages[0].content).not.toContain('請使用繁體中文回答');
});

test('空文本、空译文与已取消都给出明确错误', async () => {
  const chat = createTranslateChat({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => sse([]),
  });
  await expect(chat.translate('   ', '中文', { onDelta: () => undefined })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  await expect(chat.translate('Hello', '中文', { onDelta: () => undefined })).rejects.toMatchObject(
    {
      code: 'LLM_UNAVAILABLE',
    },
  );

  const controller = new AbortController();
  controller.abort();
  await expect(
    chat.translate('Hello', '中文', { onDelta: () => undefined, signal: controller.signal }),
  ).rejects.toMatchObject({ code: 'CANCELLED' });
});

test('流式翻译中途取消会抛 CANCELLED 且错误文案为英文', async () => {
  const controller = new AbortController();
  const chat = createTranslateChat({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => sse(['你', '好']),
  });
  await expect(
    chat.translate('Hello', '中文', {
      signal: controller.signal,
      onDelta: () => controller.abort(),
    }),
  ).rejects.toMatchObject({ code: 'CANCELLED', message: 'Translation cancelled' });

  const lastController = new AbortController();
  let count = 0;
  const chatLast = createTranslateChat({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => sse(['你', '好']),
  });
  await expect(
    chatLast.translate('Hello', '中文', {
      signal: lastController.signal,
      onDelta: () => {
        count += 1;
        if (count === 2) lastController.abort();
      },
    }),
  ).rejects.toMatchObject({ code: 'CANCELLED', message: 'Translation cancelled' });
});
