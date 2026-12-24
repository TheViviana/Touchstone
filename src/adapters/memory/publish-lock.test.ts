import { expect, test } from 'vitest';
import { createMemoryPublishLock } from './publish-lock';
import { createMemoryPublishStorage } from './publish-storage';

test('内存发布锁互斥，释放后可再次获取', async () => {
  const lock = createMemoryPublishLock();
  const lease = await lock.acquire();

  await expect(lock.acquire()).rejects.toMatchObject({ code: 'STATE_INVALID' });

  await lease.release();
  await lease.release();
  await expect(lock.acquire()).resolves.toBeDefined();
});

test('内存发布存储保持临时文件与 rename 语义', async () => {
  const storage = createMemoryPublishStorage();
  const temp = await storage.writeTemp('custom-documents/kb-a.json', '{"v":1}');
  expect(temp).not.toBe('custom-documents/kb-a.json');
  await expect(storage.read('custom-documents/kb-a.json')).resolves.toBeNull();

  await storage.rename(temp, 'custom-documents/kb-a.json');
  await expect(storage.read('custom-documents/kb-a.json')).resolves.toBe('{"v":1}');
  await expect(storage.list('custom-documents')).resolves.toEqual(['kb-a.json']);

  await storage.remove('custom-documents/kb-a.json');
  await expect(storage.list('custom-documents')).resolves.toEqual([]);
});

test('rename 缺源文件时显式报错', async () => {
  const storage = createMemoryPublishStorage();
  await expect(storage.rename('custom-documents/missing.tmp', 'a.json')).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});
