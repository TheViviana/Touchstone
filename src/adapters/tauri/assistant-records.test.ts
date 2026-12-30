import { expect, test, vi } from 'vitest';
import {
  createTauriChatHistoryStore,
  createTauriConceptRecordStore,
  createTauriMemoryRecordStore,
  createTauriVerdictRecordStore,
} from './assistant-records';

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

test('长期回忆读写工作区 assistant/memories.json，读不到返回 null', async () => {
  const fs = {
    readText: vi.fn(async () => '{"editor":[],"chat":[]}'),
    writeAtomic: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
  };
  const store = createTauriMemoryRecordStore(fs);
  await expect(store.load()).resolves.toBe('{"editor":[],"chat":[]}');
  expect(fs.readText).toHaveBeenCalledWith('assistant/memories.json');
  await store.save('{"editor":[],"chat":[]}');
  expect(fs.writeAtomic).toHaveBeenCalledWith('assistant/memories.json', '{"editor":[],"chat":[]}');
  fs.readText.mockRejectedValueOnce(new Error('文件不存在'));
  await expect(store.load()).resolves.toBeNull();
});

test('结论记录读写 .touchstone/verdicts/records.json，读不到返回 null', async () => {
  const fs = {
    readText: vi.fn(async () => '{}'),
    writeAtomic: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
  };
  const store = createTauriVerdictRecordStore(fs);
  await expect(store.load()).resolves.toBe('{}');
  expect(fs.readText).toHaveBeenCalledWith('.touchstone/verdicts/records.json');
  await store.save('{"note-1":{}}');
  expect(fs.writeAtomic).toHaveBeenCalledWith('.touchstone/verdicts/records.json', '{"note-1":{}}');
  fs.readText.mockRejectedValueOnce(new Error('文件不存在'));
  await expect(store.load()).resolves.toBeNull();
});
