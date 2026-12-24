import { expect, test, vi } from 'vitest';
import type { FsEntry, FsPort, FsStat } from './fs';
import { createTauriPublishStorage } from './publish-storage';

function statOf(path: string, exists: boolean, isFile = true): FsStat {
  return { exists, isFile: exists && isFile, isDir: exists && !isFile, size: 0, path };
}

function fakeFs(overrides: Partial<FsPort> = {}): FsPort {
  return {
    readText: vi.fn(async () => ''),
    readBytes: vi.fn(async () => new Uint8Array()),
    writeAtomic: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
    writeBytes: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
    list: vi.fn(async (): Promise<FsEntry[]> => []),
    stat: vi.fn(async (path: string) => statOf(path, false)),
    moveFile: vi.fn(async () => true),
    moveToTrash: vi.fn(async () => '.touchstone/trash/x'),
    hashFile: vi.fn(async () => 'h'),
    ...overrides,
  };
}

test('缺文件读取返回 null，不把缺失当错误', async () => {
  const storage = createTauriPublishStorage({ fs: fakeFs() });
  await expect(storage.read('custom-documents/kb-a.json')).resolves.toBeNull();
});

test('写临时文件后用原生原子移动落到目标，不再复制读回或把临时文件移进 trash', async () => {
  const files = new Map<string, string>([['custom-documents/kb-a.json', '{"v":1}']]);
  const writeAtomic = vi.fn(async (path: string, contents: string) => {
    files.set(path, contents);
    return { hash: 'h', bytes: contents.length };
  });
  const readText = vi.fn(async (path: string) => {
    const text = files.get(path);
    if (text === undefined) throw new Error(`missing ${path}`);
    return text;
  });
  const moveFile = vi.fn(async (from: string, to: string) => {
    const contents = files.get(from);
    if (contents === undefined) throw new Error(`missing ${from}`);
    files.delete(from);
    files.set(to, contents);
    return true;
  });
  const fs = fakeFs({ writeAtomic, readText, moveFile });
  const storage = createTauriPublishStorage({ fs });

  const temp = await storage.writeTemp('custom-documents/kb-a.json', '{"v":2}');
  expect(temp).toContain('custom-documents/kb-a.json.tmp-');
  await storage.rename(temp, 'custom-documents/kb-a.json');

  expect(files.get('custom-documents/kb-a.json')).toBe('{"v":2}');
  expect(files.has(temp)).toBe(false);
  expect(writeAtomic).toHaveBeenCalledTimes(1);
  expect(readText).not.toHaveBeenCalled();
  expect(moveFile).toHaveBeenCalledWith(temp, 'custom-documents/kb-a.json');
  expect(fs.moveToTrash).not.toHaveBeenCalled();
});

test('remove 对缺失文件幂等，存在的文件移入 trash', async () => {
  const fs = fakeFs({
    stat: vi
      .fn()
      .mockResolvedValueOnce(statOf('custom-documents/missing.json', false))
      .mockResolvedValueOnce(statOf('custom-documents/kb-a.json', true)),
  });
  const storage = createTauriPublishStorage({ fs });

  await storage.remove('custom-documents/missing.json');
  await storage.remove('custom-documents/kb-a.json');

  expect(fs.moveToTrash).toHaveBeenCalledTimes(1);
  expect(fs.moveToTrash).toHaveBeenCalledWith('custom-documents/kb-a.json');
});

test('list 只返回文件并按名称排序，目录缺失返回空数组', async () => {
  const fs = fakeFs({
    stat: vi
      .fn()
      .mockResolvedValueOnce(statOf('custom-documents', true, false))
      .mockResolvedValueOnce(statOf('custom-documents', false)),
    list: vi.fn(async (): Promise<FsEntry[]> => [
      { name: 'b.json', path: 'custom-documents/b.json', kind: 'file', size: 1 },
      { name: 'a.json', path: 'custom-documents/a.json', kind: 'file', size: 1 },
      { name: 'nested', path: 'custom-documents/nested', kind: 'dir', size: 0 },
    ]),
  });
  const storage = createTauriPublishStorage({ fs });

  await expect(storage.list('custom-documents')).resolves.toEqual(['a.json', 'b.json']);
  await expect(storage.list('custom-documents')).resolves.toEqual([]);
});
