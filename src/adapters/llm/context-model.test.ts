import { expect, test, vi } from 'vitest';
import type { ChatOptions, OmlxAdapter } from './omlx';
import { createOmlxContextGenerator } from './context-model';

test('上下文生成：启用 JSON 结构化输出，一次为全部块生成规范化上下文', async () => {
  const chat = vi.fn(async (options: ChatOptions) => ({
    content:
      options.messages[1]?.content.includes('块二') === true
        ? JSON.stringify({ contexts: [' 第一篇：\n讲备份频率 ', '第二篇：讲恢复演练'] })
        : JSON.stringify({ contexts: ['单块上下文'] }),
    model: 'm',
  }));
  const generator = createOmlxContextGenerator({ chat } as unknown as Pick<OmlxAdapter, 'chat'>);
  const signal = new AbortController().signal;
  await expect(
    generator.generate({
      title: '备份策略',
      lead: '每周备份',
      blocks: ['块一', '块二'],
      signal,
    }),
  ).resolves.toEqual(['第一篇： 讲备份频率', '第二篇：讲恢复演练']);
  const options = chat.mock.calls[0]?.[0] as ChatOptions;
  expect(options.responseFormat).toEqual({ type: 'json_object' });
  expect(options.signal).toBe(signal);
  expect(options.maxTokens).toBe(2048);
  expect(options.timeoutMs).toBe(120_000);
  expect(options.model).toBeUndefined();
  expect(options.messages[0]?.content).toContain('不超过 60 字');
  expect(options.messages[1]?.content).toBe(
    JSON.stringify({ title: '备份策略', lead: '每周备份', blocks: ['块一', '块二'] }),
  );

  // 不传 signal 时不向适配器传 signal 键。
  chat.mockClear();
  await generator.generate({ title: 't', lead: '', blocks: ['块'] });
  expect('signal' in (chat.mock.calls[0]?.[0] as ChatOptions)).toBe(false);
});

test('空块列表不调用模型直接返回空数组', async () => {
  const chat = vi.fn();
  const generator = createOmlxContextGenerator({ chat } as unknown as Pick<OmlxAdapter, 'chat'>);
  await expect(generator.generate({ title: 't', lead: '', blocks: [] })).resolves.toEqual([]);
  expect(chat).not.toHaveBeenCalled();
});

test('非法 JSON、条数不一致或空上下文都抛 LLM_UNAVAILABLE', async () => {
  async function run(content: string, blocks: string[]): Promise<unknown> {
    const chat = vi.fn(async () => ({ content, model: 'm' }));
    const generator = createOmlxContextGenerator({ chat } as unknown as Pick<OmlxAdapter, 'chat'>);
    return generator.generate({ title: 't', lead: '', blocks });
  }
  await expect(run('不是 JSON', ['a'])).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: expect.stringContaining('Context generation failed'),
  });
  await expect(run('{"contexts":["只有一条"]}', ['a', 'b'])).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: expect.stringContaining('Context count mismatch'),
  });
  await expect(run('{"contexts":["   "]}', ['a'])).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: expect.stringContaining('empty context'),
  });
});

test('可显式指定上下文模型、超时与输出上限', async () => {
  const chat = vi.fn(async (options: ChatOptions) => {
    void options;
    return { content: '{"contexts":["上下文"]}', model: 'm' };
  });
  const generator = createOmlxContextGenerator({ chat } as unknown as Pick<OmlxAdapter, 'chat'>, {
    model: 'ctx-model',
    timeoutMs: 180_000,
    maxTokens: 4096,
  });
  await generator.generate({ title: 't', lead: '', blocks: ['a'] });
  const options = chat.mock.calls[0]?.[0] as ChatOptions;
  expect(options.model).toBe('ctx-model');
  expect(options.timeoutMs).toBe(180_000);
  expect(options.maxTokens).toBe(4096);
});
