import { expect, test, vi } from 'vitest';
import { createMemoryTranslationStore } from '@adapters';
import { buildTranslationAlignment, contentHashOf, renderTranslationMarkdown } from '@kernel';
import type {
  OnlineTranslatePort,
  TranslateChatPort,
  TranslateSegment,
  TranslationStore,
} from '@ports';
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

test('已命中的缓存段与本次取消前新完成的段一起保留', async () => {
  const body = '甲。\n\n乙。\n\n丙。';
  const store = createMemoryTranslationStore();
  await seedSaved(store, body, [{ index: 0, text: 'A.' }]);
  const calls: string[] = [];
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => {
      calls.push(text);
      return `译:${text}`;
    }),
    store,
    clock,
  });
  const segments: TranslateSegment[] = [];
  const onSaved = vi.fn();

  await expect(
    service.start({
      text: body,
      mode: 'ai',
      targetLang: '英文',
      noteId: 'n1',
      handlers: {
        onSegment: (segment) => {
          segments.push(segment);
          if (segment.index === 1) service.cancel();
        },
        onSaved,
      },
    }),
  ).rejects.toMatchObject({ code: 'CANCELLED' });

  expect(calls).toEqual(['乙。']);
  expect(segments.map((segment) => segment.index)).toEqual([0, 1]);
  expect(onSaved).not.toHaveBeenCalled();
  const saved = await store.load('n1', '英文');
  expect(saved?.alignment.segments).toEqual([
    { index: 0, startLine: 1, endLine: 1, source: '甲。', text: 'A.' },
    { index: 1, startLine: 3, endLine: 3, source: '乙。', text: '译:乙。' },
  ]);
});

test('取消后的部分保存未完成时，新的开始会等保存落盘后再读缓存', async () => {
  const inner = createMemoryTranslationStore();
  const events: string[] = [];
  let releaseSave!: () => void;
  let markSaveStarted!: () => void;
  const saveStarted = new Promise<void>((resolve) => {
    markSaveStarted = resolve;
  });
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  const store: TranslationStore = {
    save: async (input) => {
      events.push('save:start');
      markSaveStarted();
      await saveGate;
      const paths = await inner.save(input);
      events.push('save:end');
      return paths;
    },
    load: async (noteId, lang) => {
      events.push('load');
      return inner.load(noteId, lang);
    },
  };
  let pendingOnce = true;
  const chat = chatPort(async (text, _lang, handlers) => {
    if (text === '乙。' && pendingOnce) {
      pendingOnce = false;
      return new Promise<string>((_resolve, reject) => {
        handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return `译:${text}`;
  });
  const body = '甲。\n\n乙。';
  const service = createTranslateService({
    online: onlinePort(),
    chat,
    store,
    clock,
    retryDelayMs: 0,
  });
  const firstSegments: TranslateSegment[] = [];
  const first = service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => firstSegments.push(segment) },
  });
  const firstOutcome = first.then(
    () => 'resolved',
    (error: unknown) => error,
  );
  await vi.waitFor(() => expect(firstSegments).toHaveLength(1));
  service.cancel();
  await saveStarted;
  const beforeSecond = events.length;
  expect(events).toEqual(['load', 'save:start']);

  const secondSegments: TranslateSegment[] = [];
  const second = service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => secondSegments.push(segment) },
  });
  await Promise.resolve();
  expect(events.slice(beforeSecond)).toEqual([]);

  releaseSave();
  const firstError = await firstOutcome;
  expect(firstError).toMatchObject({ code: 'CANCELLED' });
  await second;

  expect(events.slice(beforeSecond, beforeSecond + 2)).toEqual(['save:end', 'load']);
  expect(secondSegments).toEqual([
    { index: 0, source: '甲。', text: '译:甲。' },
    { index: 1, source: '乙。', text: '译:乙。' },
  ]);
});

test('读取缓存期间取消会中止且不请求模型', async () => {
  const inner = createMemoryTranslationStore();
  let releaseLoad!: (value: null) => void;
  let markLoadStarted!: () => void;
  const loadStarted = new Promise<void>((resolve) => {
    markLoadStarted = resolve;
  });
  const loadGate = new Promise<null>((resolve) => {
    releaseLoad = resolve;
  });
  const store: TranslationStore = {
    save: (input) => inner.save(input),
    load: () => {
      markLoadStarted();
      return loadGate;
    },
  };
  const chatSpy = vi.fn(async () => '不应请求模型');
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(chatSpy),
    store,
    clock,
  });
  const running = service.start({
    text: '甲。',
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: () => undefined },
  });
  await loadStarted;
  service.cancel();
  releaseLoad(null);

  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(chatSpy).not.toHaveBeenCalled();
});

test('计算原文哈希期间取消不会继续读缓存', async () => {
  const store = createMemoryTranslationStore();
  const loadSpy = vi.spyOn(store, 'load');
  const chatSpy = vi.fn(async () => '不应请求模型');
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(chatSpy),
    store: { save: (input) => store.save(input), load: loadSpy },
    clock,
  });
  const running = service.start({
    text: '甲。',
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: () => undefined },
  });
  service.cancel();

  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(loadSpy).not.toHaveBeenCalled();
  expect(chatSpy).not.toHaveBeenCalled();
});

test('联网取消后适配器仍回调段落和进度也会被忽略', async () => {
  const online: OnlineTranslatePort = {
    translate: vi.fn(
      (_text, _lang, handlers) =>
        new Promise<string>((resolve) => {
          handlers.signal?.addEventListener('abort', () => {
            handlers.onSegment({ index: 0, source: '甲。', text: '迟到译文' });
            handlers.onProgress?.({ done: 1, total: 1 });
            resolve('迟到译文');
          });
        }),
    ),
  };
  const segments: TranslateSegment[] = [];
  const progress: Array<{ done: number; total: number }> = [];
  const service = createTranslateService({ online });
  const running = service.start({
    text: '甲。',
    mode: 'online',
    targetLang: '英文',
    handlers: {
      onSegment: (segment) => segments.push(segment),
      onProgress: (value) => progress.push(value),
    },
  });
  service.cancel();

  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(segments).toEqual([]);
  expect(progress).toEqual([]);
});

test('联网中途失败时保留已完成段落并抛出原错误', async () => {
  const body = '甲。\n\n乙。';
  const store = createMemoryTranslationStore();
  const online = onlinePort(async (_text, _lang, handlers) => {
    handlers.onProgress?.({ done: 1, total: 2 });
    handlers.onSegment({ index: 0, source: '甲。', text: 'A.' });
    throw new Error('网络失败');
  });
  const service = createTranslateService({ online, store, clock });

  await expect(
    service.start({
      text: body,
      mode: 'online',
      targetLang: '英文',
      noteId: 'n1',
      handlers: { onSegment: () => undefined },
    }),
  ).rejects.toMatchObject({ message: '网络失败' });

  const saved = await store.load('n1', '英文');
  expect(saved?.alignment.segments.map((segment) => segment.index)).toEqual([0]);
});

test('AI 非 Error 失败给出 LLM_UNAVAILABLE，且支持增量回调', async () => {
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (_text, _lang, handlers) => {
      handlers.onDelta('半截');
      throw 'boom';
    }),
    retryDelayMs: 0,
  });

  await expect(
    service.start({
      text: '甲。',
      mode: 'ai',
      targetLang: '英文',
      handlers: { onSegment: () => undefined },
    }),
  ).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE' });
});

test('AI 重试等待期间取消以 CANCELLED 结束', async () => {
  const calls: string[] = [];
  const chat = chatPort(async (text) => {
    calls.push(text);
    throw new Error('第一次失败');
  });
  const service = createTranslateService({
    online: onlinePort(),
    chat,
    retryDelayMs: 10,
  });
  const running = service.start({
    text: '甲。',
    mode: 'ai',
    targetLang: '英文',
    handlers: { onSegment: () => undefined },
  });
  await vi.waitFor(() => expect(calls).toEqual(['甲。']));
  service.cancel();

  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(calls).toEqual(['甲。']);
});

test('AI 请求忽略取消标识晚返回时不再推送译文', async () => {
  let release!: (value: string) => void;
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const chat = chatPort(async (_text, _lang, handlers) => {
    handlers.onDelta('半截');
    markStarted();
    return new Promise<string>((resolve) => {
      release = resolve;
    });
  });
  const service = createTranslateService({ online: onlinePort(), chat });
  const segments: TranslateSegment[] = [];
  const running = service.start({
    text: '甲。',
    mode: 'ai',
    targetLang: '英文',
    handlers: { onSegment: (segment) => segments.push(segment) },
  });
  await started;
  service.cancel();
  release('迟到译文');

  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(segments).toEqual([]);
});

test('推送缓存段时取消会停止后续缓存段推送', async () => {
  const body = '甲。\n\n乙。';
  const store = createMemoryTranslationStore();
  await seedSaved(store, body, [
    { index: 0, text: 'A.' },
    { index: 1, text: 'B.' },
  ]);
  const chatSpy = vi.fn(async () => '不应请求模型');
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(chatSpy),
    store,
    clock,
  });
  const segments: TranslateSegment[] = [];
  const running = service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: {
      onSegment: (segment) => {
        segments.push(segment);
        service.cancel();
      },
    },
  });

  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(segments.map((segment) => segment.index)).toEqual([0]);
  expect(chatSpy).not.toHaveBeenCalled();
});

test('未注入时钟时落盘对齐映射使用当前时间', async () => {
  const store = createMemoryTranslationStore();
  const service = createTranslateService({ online: onlinePort(), store });
  await service.start({
    text: '甲。',
    mode: 'online',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: () => undefined },
  });
  const saved = await store.load('n1', '英文');
  expect(Number.isNaN(Date.parse(saved?.alignment.createdAt ?? ''))).toBe(false);
});

test('取消时部分保存失败仍保留取消结果，新的开始吞掉旧保存失败后照常继续', async () => {
  const inner = createMemoryTranslationStore();
  const events: string[] = [];
  let saveCalls = 0;
  let rejectSave!: (error: Error) => void;
  let markSaveStarted!: () => void;
  const saveStarted = new Promise<void>((resolve) => {
    markSaveStarted = resolve;
  });
  const store: TranslationStore = {
    save: (input) => {
      saveCalls += 1;
      if (saveCalls === 1) {
        events.push('save:start');
        markSaveStarted();
        return new Promise((_resolve, reject) => {
          rejectSave = reject;
        });
      }
      events.push('save:retry');
      return inner.save(input);
    },
    load: async (noteId, lang) => {
      events.push('load');
      return inner.load(noteId, lang);
    },
  };
  let pendingOnce = true;
  const chat = chatPort(async (text, _lang, handlers) => {
    if (text === '乙。' && pendingOnce) {
      pendingOnce = false;
      return new Promise<string>((_resolve, reject) => {
        handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return `译:${text}`;
  });
  const body = '甲。\n\n乙。';
  const service = createTranslateService({
    online: onlinePort(),
    chat,
    store,
    clock,
    retryDelayMs: 0,
  });
  const firstSegments: TranslateSegment[] = [];
  const first = service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => firstSegments.push(segment) },
  });
  const firstOutcome = first.then(
    () => 'resolved',
    (error: unknown) => error,
  );
  await vi.waitFor(() => expect(firstSegments).toHaveLength(1));
  service.cancel();
  await saveStarted;

  const secondSegments: TranslateSegment[] = [];
  const second = service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: (segment) => secondSegments.push(segment) },
  });
  await Promise.resolve();
  expect(events).toEqual(['load', 'save:start']);

  rejectSave(new Error('磁盘只读'));
  const firstError = await firstOutcome;
  expect(firstError).toMatchObject({ code: 'CANCELLED' });
  await second;

  expect(events.slice(0, 3)).toEqual(['load', 'save:start', 'load']);
  expect(secondSegments).toEqual([
    { index: 0, source: '甲。', text: '译:甲。' },
    { index: 1, source: '乙。', text: '译:乙。' },
  ]);
});
