import { describe, expect, test, vi } from 'vitest';
import type { ChatOptions, ChatResult } from './omlx';
import { createOmlxToolChat } from './tool-chat';

describe('oMLX 工具对话适配器', () => {
  test('把 camelCase 工具消息映射为 oMLX 字段并透传 tools/model/signal', async () => {
    const reply: ChatResult = {
      content: '最终回答',
      model: 'm1',
      reasoning: '思考',
      toolCalls: [
        { id: 'c1', type: 'function', function: { name: 'search_notes', arguments: '{}' } },
      ],
    };
    const chat = vi.fn(async (options: ChatOptions): Promise<ChatResult> => {
      void options;
      return reply;
    });
    const port = createOmlxToolChat({ chat });
    const controller = new AbortController();
    const tools = [
      {
        type: 'function' as const,
        function: { name: 'search_notes', parameters: { type: 'object' } },
      },
    ];
    const result = await port.chat({
      messages: [
        { role: 'system', content: '系统' },
        { role: 'user', content: '问题' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [
            { id: 'c1', type: 'function', function: { name: 'search_notes', arguments: '{}' } },
          ],
        },
        { role: 'tool', content: '{"ok":true}', toolCallId: 'c1', name: 'search_notes' },
      ],
      tools,
      model: 'm1',
      signal: controller.signal,
    });
    expect(chat).toHaveBeenCalledTimes(1);
    const options = chat.mock.calls[0]![0];
    expect(options.model).toBe('m1');
    expect(options.tools).toEqual(tools);
    expect(options.signal).toBe(controller.signal);
    expect(options.messages[2]).toEqual({
      role: 'assistant',
      content: '',
      tool_calls: [
        { id: 'c1', type: 'function', function: { name: 'search_notes', arguments: '{}' } },
      ],
    });
    expect(options.messages[3]).toEqual({
      role: 'tool',
      content: '{"ok":true}',
      tool_call_id: 'c1',
      name: 'search_notes',
    });
    expect(result).toEqual({
      content: '最终回答',
      model: 'm1',
      reasoning: '思考',
      toolCalls: [
        { id: 'c1', type: 'function', function: { name: 'search_notes', arguments: '{}' } },
      ],
    });
  });

  test('没有工具与推理时只返回正文，不注入 undefined 字段', async () => {
    const port = createOmlxToolChat({
      chat: async () => ({ content: '纯文本', model: '' }),
    });
    const result = await port.chat({ messages: [{ role: 'user', content: '你好' }] });
    expect(result).toEqual({ content: '纯文本' });
  });
});
