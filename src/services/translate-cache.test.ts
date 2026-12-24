import { expect, test, vi } from 'vitest';
import { createMemoryTranslationStore } from '@adapters';
import { buildTranslationAlignment, contentHashOf, renderTranslationMarkdown } from '@kernel';
import type { OnlineTranslatePort, TranslateChatPort, TranslateSegment } from '@ports';
import { createTranslateService } from './translate-service';

const clock = { now: () => '2026-12-24T00:00:00.000Z' };

function onlinePort(
  translate: OnlineTranslatePort['translate'] = async (text, _lang, handlers) => {
    handlers.onProgress?.({ done: 1, total: 1 });
    handlers.onSegment({ index: 0, source: text, text: '译文' });
    return '译文';
  },
): OnlineTranslatePort {
  return { translate: vi.fn(translate) };
}

function chatPort(translate: TranslateChatPort['translate']): TranslateChatPort {
  return { translate };
}

async function seedSaved(
  store: ReturnType<typeof createMemoryTranslationStore>,
  body: string,
  segments: readonly { index: number; text: string }[],
  lang = '英文',
) {
  const alignment = buildTranslationAlignment({
    noteId: 'n1',
    lang,
    mode: 'ai',
    sourceHash: await contentHashOf(body),
    createdAt: clock.now(),
    source: body,
    segments,
  });
  await store.save({ alignment, markdown: renderTranslationMarkdown(alignment) });
}

test('整篇缓存命中时不请求模型，直接推送已保存译文并提示复用', async () => {
  const body = '甲。\n\n乙。';
  const store = createMemoryTranslationStore();
  await seedSaved(store, body, [
    { index: 0, text: 'A.' },
    { index: 1, text: 'B.' },
  ]);
  const chat = chatPort(vi.fn(async () => '不应请求模型'));
  const service = createTranslateService({ online: onlinePort(), chat, store, clock });
  const segments: TranslateSegment[] = [];
  const progress: Array<{ done: number; total: number }> = [];
  const onCacheHit = vi.fn();
  const onSaved = vi.fn();

  await service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: {
      onSegment: (segment) => segments.push(segment),
      onProgress: (value) => progress.push(value),
      onCacheHit,
      onSaved,
    },
  });

  expect(chat.translate).not.toHaveBeenCalled();
  expect(segments).toEqual([
    { index: 0, source: '甲。', text: 'A.' },
    { index: 1, source: '乙。', text: 'B.' },
  ]);
  expect(onCacheHit).toHaveBeenCalledWith(2);
  expect(onSaved).not.toHaveBeenCalled();
  expect(progress.at(-1)).toEqual({ done: 2, total: 2 });
});

test('联网模式整篇缓存命中同样不请求联网端点', async () => {
  const body = '甲。';
  const store = createMemoryTranslationStore();
  await seedSaved(store, body, [{ index: 0, text: 'A.' }]);
  const online = onlinePort();
  const service = createTranslateService({ online, store, clock });
  const segments: TranslateSegment[] = [];

  await service.start({
    text: body,
    mode: 'online',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => segments.push(segment), onProgress: () => undefined },
  });

  expect(online.translate).not.toHaveBeenCalled();
  expect(segments).toEqual([{ index: 0, source: '甲。', text: 'A.' }]);
});

test('原文哈希变化时缓存失效，重新请求模型并覆盖旧译文', async () => {
  const store = createMemoryTranslationStore();
  await seedSaved(store, '旧文。', [{ index: 0, text: 'Old.' }]);
  const chatSpy = vi.fn(async (text: string) => `译:${text}`);
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(chatSpy),
    store,
    clock,
  });
  const segments: TranslateSegment[] = [];
  const onCacheHit = vi.fn();
  const onSaved = vi.fn();

  const body = '新文。';
  await service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: {
      onSegment: (segment) => segments.push(segment),
      onCacheHit,
      onSaved,
    },
  });

  expect(chatSpy).toHaveBeenCalledTimes(1);
  expect(onCacheHit).not.toHaveBeenCalled();
  expect(segments).toEqual([{ index: 0, source: '新文。', text: '译:新文。' }]);
  expect(onSaved).toHaveBeenCalledTimes(1);
  const saved = await store.load('n1', '英文');
  expect(saved?.alignment.sourceHash).toBe(await contentHashOf(body));
  expect(saved?.alignment.segments[0]?.text).toBe('译:新文。');
});

test('联网模式下部分段落缓存命中，只把剩余段落发给端点并回填原段落序号', async () => {
  const body = '甲。\n\n乙。';
  const store = createMemoryTranslationStore();
  await seedSaved(store, body, [{ index: 0, text: 'A.' }]);
  const online = onlinePort(async (text, _lang, handlers) => {
    handlers.onProgress?.({ done: 1, total: 1 });
    handlers.onSegment({ index: 0, source: text, text: 'B.' });
    return 'B.';
  });
  const service = createTranslateService({ online, store, clock });
  const segments: TranslateSegment[] = [];
  const progress: Array<{ done: number; total: number }> = [];
  const onCacheHit = vi.fn();
  const onSaved = vi.fn();

  await service.start({
    text: body,
    mode: 'online',
    targetLang: '英文',
    noteId: 'n1',
    handlers: {
      onSegment: (segment) => segments.push(segment),
      onProgress: (value) => progress.push(value),
      onCacheHit,
      onSaved,
    },
  });

  expect(online.translate).toHaveBeenCalledWith('乙。', '英文', expect.any(Object));
  expect(onCacheHit).toHaveBeenCalledWith(1);
  expect(onSaved).toHaveBeenCalledTimes(1);
  expect(segments).toEqual([
    { index: 0, source: '甲。', text: 'A.' },
    { index: 1, source: '乙。', text: 'B.' },
  ]);
  expect(progress.at(-1)).toEqual({ done: 2, total: 2 });
  const saved = await store.load('n1', '英文');
  expect(saved?.alignment.segments.map((segment) => segment.index)).toEqual([0, 1]);
});

test('AI 取消后已完成块落盘保留，续译只请求未完成段落', async () => {
  const body = '甲。\n\n乙。\n\n丙。';
  const store = createMemoryTranslationStore();
  const chat = chatPort(async (text, _lang, handlers) => {
    if (text === '乙。') {
      return new Promise<string>((_resolve, reject) => {
        handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return `译:${text}`;
  });
  const service = createTranslateService({
    online: onlinePort(),
    chat,
    store,
    clock,
    retryDelayMs: 0,
  });
  const segments: TranslateSegment[] = [];

  const running = service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => segments.push(segment) },
  });
  await vi.waitFor(() => expect(segments).toHaveLength(1));
  service.cancel();
  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(segments).toEqual([{ index: 0, source: '甲。', text: '译:甲。' }]);

  const partial = await store.load('n1', '英文');
  expect(partial?.alignment.segments).toEqual([
    { index: 0, startLine: 1, endLine: 1, source: '甲。', text: '译:甲。' },
  ]);

  const resumedCalls: string[] = [];
  const resumedSegments: TranslateSegment[] = [];
  const onSaved = vi.fn();
  const resumed = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => {
      resumedCalls.push(text);
      return `续:${text}`;
    }),
    store,
    clock,
  });
  await resumed.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: {
      onSegment: (segment) => resumedSegments.push(segment),
      onSaved,
    },
  });

  expect(resumedCalls).toEqual(['乙。', '丙。']);
  expect(resumedSegments).toEqual([
    { index: 0, source: '甲。', text: '译:甲。' },
    { index: 1, source: '乙。', text: '续:乙。' },
    { index: 2, source: '丙。', text: '续:丙。' },
  ]);
  expect(onSaved).toHaveBeenCalledTimes(1);
  const final = await store.load('n1', '英文');
  expect(final?.alignment.segments.map((segment) => segment.text)).toEqual([
    '译:甲。',
    '续:乙。',
    '续:丙。',
  ]);
});

test('长段落分块中途取消不会把半截译文当作完成块保留', async () => {
  const long = '长句内容。'.repeat(500);
  const body = `甲。\n\n${long}`;
  const store = createMemoryTranslationStore();
  const chat = chatPort(async (text, _lang, handlers) => {
    if (text.length > 1500) return `长译:${text}`;
    if (text === '甲。') return '译:甲。';
    return new Promise<string>((_resolve, reject) => {
      handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  });
  const service = createTranslateService({
    online: onlinePort(),
    chat,
    store,
    clock,
    retryDelayMs: 0,
  });
  const segments: TranslateSegment[] = [];

  const running = service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => segments.push(segment) },
  });
  await vi.waitFor(() => expect(segments).toHaveLength(2));
  service.cancel();
  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });

  const partial = await store.load('n1', '英文');
  expect(partial?.alignment.segments.map((segment) => segment.index)).toEqual([0]);
});

test('联网取消后已完成段落写入缓存，续译只发送剩余段落', async () => {
  const body = '甲。\n\n乙。';
  const store = createMemoryTranslationStore();
  const calls: string[] = [];
  let firstCall = true;
  const online = onlinePort((text, _lang, handlers) => {
    calls.push(text);
    if (firstCall) {
      firstCall = false;
      handlers.onProgress?.({ done: 1, total: 2 });
      handlers.onSegment({ index: 0, source: '甲。', text: 'A.' });
      return new Promise<string>((_resolve, reject) => {
        handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    handlers.onProgress?.({ done: 1, total: 1 });
    handlers.onSegment({ index: 0, source: '乙。', text: 'B.' });
    return Promise.resolve('B.');
  });
  const service = createTranslateService({ online, store, clock });
  const segments: TranslateSegment[] = [];

  const running = service.start({
    text: body,
    mode: 'online',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => segments.push(segment) },
  });
  await vi.waitFor(() => expect(segments).toHaveLength(1));
  service.cancel();
  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });

  const partial = await store.load('n1', '英文');
  expect(partial?.alignment.segments.map((segment) => segment.index)).toEqual([0]);

  const resumed = createTranslateService({ online, store, clock });
  const resumedSegments: TranslateSegment[] = [];
  await resumed.start({
    text: body,
    mode: 'online',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => resumedSegments.push(segment) },
  });

  expect(calls).toEqual(['甲。\n\n乙。', '乙。']);
  expect(resumedSegments).toEqual([
    { index: 0, source: '甲。', text: 'A.' },
    { index: 1, source: '乙。', text: 'B.' },
  ]);
});
