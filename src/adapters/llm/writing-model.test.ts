import { expect, test, vi } from 'vitest';
import type { OmlxAdapter } from './omlx';
import { createOmlxWritingModel } from './writing-model';

test('oMLX 写作模型把 system 与 user 消息及可选参数透传给 chat', async () => {
  const chat = vi.fn<OmlxAdapter['chat']>(async () => ({
    content: '改写结果',
    model: 'qwen3',
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  }));
  const model = createOmlxWritingModel({ chat });
  const signal = new AbortController().signal;
  const result = await model.generate({
    system: '系统提示',
    user: '用户正文',
    model: 'qwen3',
    temperature: 0.2,
    signal,
  });
  expect(result).toEqual({ content: '改写结果', model: 'qwen3' });
  expect(chat).toHaveBeenCalledWith({
    messages: [
      { role: 'system', content: '系统提示' },
      { role: 'user', content: '用户正文' },
    ],
    model: 'qwen3',
    temperature: 0.2,
    signal,
  });
});

test('未指定可选参数时不向适配器传 model/temperature/signal', async () => {
  const chat = vi.fn<OmlxAdapter['chat']>(async () => ({ content: '结果', model: 'default' }));
  const model = createOmlxWritingModel({ chat });
  await model.generate({ system: 's', user: 'u' });
  expect(chat).toHaveBeenCalledWith({
    messages: [
      { role: 'system', content: 's' },
      { role: 'user', content: 'u' },
    ],
  });
});

test('思考过程随结果返回但不进入 content', async () => {
  const chat = vi.fn<OmlxAdapter['chat']>(async () => ({
    content: '改写结果',
    model: 'reasoner',
    reasoning: '先分析原文',
  }));
  const model = createOmlxWritingModel({ chat });
  await expect(model.generate({ system: 's', user: 'u' })).resolves.toEqual({
    content: '改写结果',
    model: 'reasoner',
    reasoning: '先分析原文',
  });
});
