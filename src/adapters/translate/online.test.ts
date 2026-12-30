import { expect, test, vi } from 'vitest';
import {
  createOnlineTranslate,
  langCode,
  myMemoryLangpair,
  parseGoogle,
  parseMyMemory,
  planSegments,
  splitChunks,
} from './online';

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status });
}

function googleBody(text: string): unknown {
  return [[[text, 'source', null, null, 1]], null, 'en'];
}

function memoryBody(text: string, status = 200): unknown {
  return { responseData: { translatedText: text }, responseStatus: status };
}

test('语言码覆盖七种展示名，未知语言返回 null', () => {
  expect(langCode('中文')).toBe('zh-CN');
  expect(langCode('英文')).toBe('en');
  expect(langCode('日文')).toBe('ja');
  expect(langCode('韩文')).toBe('ko');
  expect(langCode('法文')).toBe('fr');
  expect(langCode('德文')).toBe('de');
  expect(langCode('西班牙文')).toBe('es');
  expect(langCode('zh')).toBe('zh-CN');
  expect(langCode('zh-cn')).toBe('zh-CN');
  expect(langCode('zh-CN')).toBe('zh-CN');
  expect(langCode('en')).toBe('en');
  expect(langCode(' 中文 ')).toBe('zh-CN');
  expect(langCode('未知')).toBeNull();
});

test('Google 与 MyMemory 响应解析：错误状态不算译文', () => {
  expect(parseGoogle(googleBody('你好'))).toBe('你好');
  expect(parseGoogle([[]])).toBeNull();
  expect(parseGoogle(null)).toBeNull();

  expect(parseMyMemory(memoryBody(' 你好 '))).toBe('你好');
  expect(parseMyMemory(memoryBody("'AUTO' IS AN INVALID SOURCE LANGUAGE", 429))).toBeNull();
  expect(parseMyMemory({ responseData: {} })).toBeNull();
  expect(myMemoryLangpair('zh-CN')).toBe('Autodetect|zh-CN');
});

test('超长文本按句切块，单句超长按字符硬切', () => {
  const text = '第一句话。第二句话！第三句话？';
  expect(splitChunks(text, 8).every((chunk) => Array.from(chunk).length <= 8)).toBe(true);
  expect(splitChunks(text, 8).join('')).toBe(text);

  const long = '无标点长句'.repeat(20);
  const chunks = splitChunks(long, 30);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.join('')).toBe(long);
  expect(splitChunks('  \n ', 10)).toEqual([]);
});

test('超长段落切块后仍共享原段落序号，段数再多也不拒绝', () => {
  const paragraph = '无标点长句'.repeat(400);
  const segments = planSegments(`${paragraph}\n\n短段。`);
  expect(segments.length).toBeGreaterThanOrEqual(3);
  expect(segments[segments.length - 1]).toEqual({ paragraphIndex: 1, source: '短段。' });
  expect(segments.slice(0, -1).every((segment) => segment.paragraphIndex === 0)).toBe(true);

  const many = Array.from({ length: 1100 }, (_, index) => `段${index}。`).join('\n\n');
  expect(planSegments(many)).toHaveLength(1100);
});

test('planSegments 跳过代码块与公式块，后续段落保留原段落序号', () => {
  const text = '前文。\n\n```js\nconst a = 1;\n```\n\n$$\nE=mc^2\n$$\n\n后文。';
  expect(planSegments(text)).toEqual([
    { paragraphIndex: 0, source: '前文。' },
    { paragraphIndex: 3, source: '后文。' },
  ]);
});

test('联网翻译不把代码围栏发给外部服务', async () => {
  const queries: string[] = [];
  const fetch = vi.fn(async (input: string) => {
    const query = new URL(input).searchParams.get('q') ?? '';
    queries.push(query);
    return json(googleBody(`译:${query}`));
  });
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  const segments: Array<{ index: number; text: string }> = [];
  const output = await online.translate(
    '前文。\n\n```js\nconst secret = 1;\n```\n\n后文。',
    '中文',
    {
      onSegment: (segment) => segments.push({ index: segment.index, text: segment.text }),
    },
  );

  expect(queries.every((query) => !query.includes('secret'))).toBe(true);
  expect(segments).toEqual([
    { index: 0, text: '译:前文。' },
    { index: 2, text: '译:后文。' },
  ]);
  expect(output).toContain('前文');
  expect(output).toContain('后文');
});

test('长文不设字数上限，按段拆成多次请求逐段跑完', async () => {
  const fetch = vi.fn(async (input: string) => {
    const query = new URL(input).searchParams.get('q') ?? '';
    return json(googleBody(`译:${query}`));
  });
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  const many = Array.from({ length: 1100 }, (_, index) => `段${index}。`).join('\n\n');
  const progress: Array<{ done: number; total: number }> = [];

  const output = await online.translate(many, '中文', {
    onSegment: () => undefined,
    onProgress: (value) => progress.push(value),
  });

  // 首段会竞速两路服务，因此至少 1100 次请求。
  expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(1100);
  expect(progress.at(-1)).toEqual({ done: 1100, total: 1100 });
  expect(output).toContain('段1099');
});

test('联网翻译逐段推送译文与进度，并拼出全文', async () => {
  const fetch = vi.fn(async (input: string) => {
    const query = new URL(input).searchParams.get('q') ?? '';
    return json(googleBody(`译:${query}`));
  });
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  const segments: Array<{ index: number; text: string }> = [];
  const progress: Array<{ done: number; total: number }> = [];
  const output = await online.translate('甲。\n\n乙。', '中文', {
    onSegment: (segment) => segments.push({ index: segment.index, text: segment.text }),
    onProgress: (value) => progress.push(value),
  });

  expect(segments).toEqual([
    { index: 0, text: '译:甲。' },
    { index: 1, text: '译:乙。' },
  ]);
  expect(progress[0]).toEqual({ done: 0, total: 2 });
  expect(progress[progress.length - 1]).toEqual({ done: 2, total: 2 });
  expect(output).toBe('译:甲。\n\n译:乙。');
  // 首段双线路竞速各请求一次，第二段只跑胜出线路（Google）。
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('Google 失败回退 MyMemory，下一段沿用胜出线路', async () => {
  const calls: string[] = [];
  const fetch = vi.fn(async (input: string) => {
    if (input.startsWith('https://translate.googleapis.com')) {
      calls.push('google');
      throw new Error('offline');
    }
    calls.push('mymemory');
    const query = new URL(input).searchParams.get('q') ?? '';
    return json(memoryBody(`忆:${query}`));
  });
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  const segments: string[] = [];
  const output = await online.translate('甲。\n\n乙。', '英文', {
    onSegment: (segment) => segments.push(segment.text),
  });
  expect(segments).toEqual(['忆:甲。', '忆:乙。']);
  expect(output).toBe('忆:甲。\n\n忆:乙。');
  // 首段竞速两条线路都会试；后续段只跑 MyMemory（Google 的重试可能晚于断言返回）。
  expect(calls.filter((item) => item === 'google').length).toBeGreaterThanOrEqual(1);
  expect(calls.filter((item) => item === 'mymemory')).toHaveLength(2);
});

test('两条线路都失败时返回网络错误，并重试一次', async () => {
  const fetch = vi.fn(async () => {
    throw new Error('offline');
  });
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  await expect(
    online.translate('甲。', '中文', { onSegment: () => undefined }),
  ).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: 'Online translation request failed',
  });
  // 每条线路各两次（首次 + 重试）。
  expect(fetch).toHaveBeenCalledTimes(4);
});

test('HTTP 错误与非法 JSON 都给出明确提示', async () => {
  const http = createOnlineTranslate({
    fetch: async () => new Response('bad', { status: 500 }),
    retryDelayMs: 0,
  });
  await expect(
    http.translate('甲。', '中文', { onSegment: () => undefined }),
  ).rejects.toMatchObject({ message: 'Online translation service returned an error status' });

  const invalid = createOnlineTranslate({
    fetch: async () => new Response('not json', { status: 200 }),
    retryDelayMs: 0,
  });
  await expect(
    invalid.translate('甲。', '中文', { onSegment: () => undefined }),
  ).rejects.toMatchObject({ message: 'Online translation response is not valid' });
});

test('取消后不再继续翻译', async () => {
  const controller = new AbortController();
  const fetch = vi.fn(
    (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
        controller.abort();
      }),
  );
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  await expect(
    online.translate('甲。', '中文', {
      onSegment: () => undefined,
      signal: controller.signal,
    }),
  ).rejects.toMatchObject({ code: 'CANCELLED' });
});

test('空文本与不支持的语言都被拦截', async () => {
  const online = createOnlineTranslate({ fetch: async () => json(googleBody('x')) });
  await expect(
    online.translate('   ', '中文', { onSegment: () => undefined }),
  ).rejects.toMatchObject({ message: 'Nothing to translate' });
  await expect(
    online.translate('甲。', '世界语', { onSegment: () => undefined }),
  ).rejects.toMatchObject({ message: 'Unsupported target language' });
});

test('联网翻译发送前遮住 URL，返回后还原，纯 URL 段落不发请求', async () => {
  const queries: string[] = [];
  const fetch = vi.fn(async (input: string) => {
    const query = new URL(input).searchParams.get('q') ?? '';
    queries.push(query);
    return json(googleBody(`译:${query}`));
  });
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  const segments: Array<{ index: number; source: string; text: string }> = [];
  const output = await online.translate(
    'https://example.com/only\n\n参见 [文档](https://example.com/docs) 与 https://example.org/a。',
    '中文',
    { onSegment: (segment) => segments.push(segment) },
  );

  expect(queries.length).toBeGreaterThanOrEqual(1);
  expect(queries.every((query) => !query.includes('http'))).toBe(true);
  expect(segments).toEqual([
    {
      index: 1,
      source: '参见 [文档](https://example.com/docs) 与 https://example.org/a。',
      text: '译:参见 [文档](https://example.com/docs) 与 https://example.org/a。',
    },
  ]);
  expect(output).toBe('译:参见 [文档](https://example.com/docs) 与 https://example.org/a。');
});

test('MyMemory 回退线路同样遮住 URL，分块切句不会切进 URL', async () => {
  const queries: string[] = [];
  const fetch = vi.fn(async (input: string) => {
    if (input.startsWith('https://translate.googleapis.com')) throw new Error('offline');
    const query = new URL(input).searchParams.get('q') ?? '';
    queries.push(query);
    return json(memoryBody(`忆:${query}`));
  });
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  const segments: Array<{ index: number; text: string }> = [];
  const source = `${'很长的句子。'.repeat(100)}参见 https://example.com/a.b?x=1 的说明。`;
  await online.translate(source, '英文', {
    onSegment: (segment) => segments.push({ index: segment.index, text: segment.text }),
  });

  expect(queries.length).toBeGreaterThan(1);
  expect(queries.every((query) => !query.includes('http'))).toBe(true);
  expect(segments.map((segment) => segment.text).join('')).toContain('https://example.com/a.b?x=1');
});

test('纯 URL 文本没有可翻译内容时报错', async () => {
  const fetch = vi.fn(async () => json(googleBody('x')));
  const online = createOnlineTranslate({ fetch, retryDelayMs: 0 });
  await expect(
    online.translate('https://example.com/only\n\n<https://example.org/auto>', '中文', {
      onSegment: () => undefined,
    }),
  ).rejects.toMatchObject({ message: 'Nothing to translate' });
  expect(fetch).not.toHaveBeenCalled();
});
