import { expect, test, vi } from 'vitest';
import { createTauriChatHistoryStore, createTauriConceptRecordStore } from './assistant-records';

test('概念文件按 note-id 读写；读不到返回 null，删除走回收站且幂等', async () => {
  const fs = {
    readText: vi.fn(async () => '{"terms":[]}'),
    writeAtomic: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
    moveToTrash: vi.fn(async () => '.touchstone/trash/1/x.json'),
  };
  const store = createTauriConceptRecordStore(fs);

  await expect(store.load('note-1')).resolves.toBe('{"terms":[]}');
  expect(fs.readText).toHaveBeenCalledWith('concepts/note-1.json');

  await store.save('note-1', '{"terms":["A"]}');
  expect(fs.writeAtomic).toHaveBeenCalledWith('concepts/note-1.json', '{"terms":["A"]}');

  await store.remove('note-1');
  expect(fs.moveToTrash).toHaveBeenCalledWith('concepts/note-1.json');

  fs.readText.mockRejectedValueOnce(new Error('文件不存在'));
  await expect(store.load('note-1')).resolves.toBeNull();
  fs.moveToTrash.mockRejectedValueOnce(new Error('文件不存在'));
  await expect(store.remove('note-2')).resolves.toBeUndefined();
});

test('对话历史读写固定路径，读不到返回 null', async () => {
  const fs = {
    readText: vi.fn(async () => '{}'),
    writeAtomic: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
  };
  const store = createTauriChatHistoryStore(fs);

  await expect(store.load()).resolves.toBe('{}');
  expect(fs.readText).toHaveBeenCalledWith('.touchstone/chat/sessions.json');

  await store.save('{"sessions":[]}');
  expect(fs.writeAtomic).toHaveBeenCalledWith('.touchstone/chat/sessions.json', '{"sessions":[]}');

  fs.readText.mockRejectedValueOnce(new Error('文件不存在'));
  await expect(store.load()).resolves.toBeNull();
});
