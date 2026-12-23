import { expect, test, vi } from 'vitest';
import { createTranslateService } from './translate-service';
import type { OnlineTranslatePort, TranslateChatPort } from '@ports';

function onlinePort(overrides: Partial<OnlineTranslatePort> = {}): OnlineTranslatePort {
  return {
    translate: vi.fn(async (text: string, _lang, handlers) => {
      handlers.onProgress?.({ done: 1, total: 1 });
      handlers.onSegment({ index: 0, source: text, text: '译文' });
      return '译文';
    }),
    ...overrides,
  };
}

function chatPort(translate: TranslateChatPort['translate']): TranslateChatPort {
  return { translate };
}

test('联网模式把文本交给端口并转发段落与进度', async () => {
  const online = onlinePort();
  const service = createTranslateService({ online });
  const segments: string[] = [];
  const progress: number[] = [];
  await service.start({
    text: '  甲。  ',
    mode: 'online',
    targetLang: '中文',
    handlers: {
      onSegment: (segment) => segments.push(segment.text),
      onProgress: (value) => progress.push(value.done),
    },
  });
  expect(online.translate).toHaveBeenCalledWith('甲。', '中文', expect.any(Object));
  expect(segments).toEqual(['译文']);
  expect(progress).toEqual([1]);
});

test('AI 模式逐段串行翻译，按原段落序号回填', async () => {
  const calls: string[] = [];
  const chat = chatPort(async (text) => {
    calls.push(text);
    return `译:${text}`;
  });
  const service = createTranslateService({ online: onlinePort(), chat });
  const segments: Array<{ index: number; text: string }> = [];
  const progress: number[] = [];
  await service.start({
    text: '甲。\n\n乙。',
    mode: 'ai',
    targetLang: '英文',
    handlers: {
      onSegment: (segment) => segments.push({ index: segment.index, text: segment.text }),
      onProgress: (value) => progress.push(value.done),
    },
  });
  expect(calls).toEqual(['甲。', '乙。']);
  expect(segments).toEqual([
    { index: 0, text: '译:甲。' },
    { index: 1, text: '译:乙。' },
  ]);
  expect(progress).toEqual([0, 1, 2]);
});

test('AI 模式不把代码块与公式块送模型，后续段落仍按原序号回填', async () => {
  const calls: string[] = [];
  const chat = chatPort(async (text) => {
    calls.push(text);
    return `译:${text}`;
  });
  const service = createTranslateService({ online: onlinePort(), chat });
  const segments: Array<{ index: number; text: string }> = [];
  const progress: Array<{ done: number; total: number }> = [];
  await service.start({
    text: '前文。\n\n```ts\nconst a = 1;\n```\n\n$$\nE=mc^2\n$$\n\n后文。',
    mode: 'ai',
    targetLang: '英文',
    handlers: {
      onSegment: (segment) => segments.push({ index: segment.index, text: segment.text }),
      onProgress: (value) => progress.push(value),
    },
  });
  expect(calls).toEqual(['前文。', '后文。']);
  expect(segments).toEqual([
    { index: 0, text: '译:前文。' },
    { index: 3, text: '译:后文。' },
  ]);
  expect(progress.at(-1)).toEqual({ done: 2, total: 2 });
});

test('AI 模式单块失败自动重试一次，第二次成功仍按段回填', async () => {
  let attempts = 0;
  const chat = chatPort(async (text) => {
    attempts += 1;
    if (attempts === 1) throw new Error('瞬时失败');
    return `译:${text}`;
  });
  const service = createTranslateService({
    online: onlinePort(),
    chat,
    retryDelayMs: 0,
  });
  const segments: string[] = [];
  await service.start({
    text: '甲。',
    mode: 'ai',
    targetLang: '中文',
    handlers: { onSegment: (segment) => segments.push(segment.text) },
  });
  expect(attempts).toBe(2);
  expect(segments).toEqual(['译:甲。']);
});

test('AI 未接入与空文本给出明确错误', async () => {
  const noChat = createTranslateService({ online: onlinePort() });
  await expect(
    noChat.start({
      text: '甲。',
      mode: 'ai',
      targetLang: '中文',
      handlers: { onSegment: () => undefined },
    }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID', message: /未接入/ });

  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => text),
  });
  await expect(
    service.start({
      text: '   ',
      mode: 'ai',
      targetLang: '中文',
      handlers: { onSegment: () => undefined },
    }),
  ).rejects.toMatchObject({ message: '没有可翻译的内容' });
});

test('联网模式空文本被拦截', async () => {
  const service = createTranslateService({ online: onlinePort() });
  await expect(
    service.start({
      text: '   ',
      mode: 'online',
      targetLang: '中文',
      handlers: { onSegment: () => undefined },
    }),
  ).rejects.toMatchObject({ message: '没有可翻译的内容' });
});

test('AI 连续失败两次会抛出最后一次错误', async () => {
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async () => {
      throw new Error('模型超时');
    }),
    retryDelayMs: 0,
  });
  await expect(
    service.start({
      text: '甲。',
      mode: 'ai',
      targetLang: '中文',
      handlers: { onSegment: () => undefined },
    }),
  ).rejects.toThrow('模型超时');
});

test('段落超过一千也不拒绝，逐块翻完最后一段', async () => {
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => text),
  });
  const many = Array.from({ length: 1100 }, (_, index) => `段${index}。`).join('\n\n');
  const segments: string[] = [];
  const progress: Array<{ done: number; total: number }> = [];

  await service.start({
    text: many,
    mode: 'ai',
    targetLang: '中文',
    handlers: {
      onSegment: (segment) => segments.push(segment.source),
      onProgress: (value) => progress.push(value),
    },
  });

  expect(segments.some((text) => text.includes('段1099'))).toBe(true);
  expect(progress.at(-1)?.done).toBe(progress.at(-1)?.total);
});

test('取消会中止在途请求，旧链条不再推送段落', async () => {
  const chat = chatPort(
    (text, _lang, handlers) =>
      new Promise<string>((_resolve, reject) => {
        handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        void text;
      }),
  );
  const service = createTranslateService({ online: onlinePort(), chat, retryDelayMs: 0 });
  const segments: string[] = [];
  const running = service.start({
    text: '甲。',
    mode: 'ai',
    targetLang: '中文',
    handlers: { onSegment: (segment) => segments.push(segment.text) },
  });
  await Promise.resolve();
  service.cancel();
  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(segments).toEqual([]);
});

test('联网模式取消同样以 CANCELLED 结束', async () => {
  const online = onlinePort({
    translate: (_text, _lang, handlers) =>
      new Promise<string>((_resolve, reject) => {
        handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  });
  const service = createTranslateService({ online });
  const running = service.start({
    text: '甲。',
    mode: 'online',
    targetLang: '中文',
    handlers: { onSegment: () => undefined },
  });
  await Promise.resolve();
  service.cancel();
  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
});
