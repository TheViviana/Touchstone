import { expect, test, vi } from 'vitest';
import { createOmlxPanoramaModel } from './panorama-model';
import type { ChatOptions } from './omlx';

test('把笔记摘要交给 oMLX chat，返回原始文本并约束引用真实 noteId', async () => {
  const chat = {
    chat: vi.fn(async (options: ChatOptions) => ({
      content: options.messages.length > 0 ? '{"statements":[]}' : '{}',
      model: 'm',
    })),
  };
  const model = createOmlxPanoramaModel(chat);
  const notes = [
    { noteId: 'note-a', title: 'Alpha', tags: ['git'], summary: '摘要' },
    { noteId: 'note-b', title: 'Beta', tags: [], summary: '' },
  ];
  await expect(model.infer(notes)).resolves.toBe('{"statements":[]}');
  const options = chat.chat.mock.calls[0]?.[0] as ChatOptions;
  expect(options.temperature).toBe(0.1);
  expect(options.responseFormat).toEqual({ type: 'json_object' });
  expect(options.messages[0]?.content).toContain('禁止编造');
  expect(options.messages[0]?.content).toContain('fromNoteId');
  expect(options.messages[1]?.content).toBe(JSON.stringify({ notes }));
});
