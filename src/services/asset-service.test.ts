import { expect, test, vi } from 'vitest';
import { createAssetResolver } from './asset-service';

function setup(bytes = new Uint8Array([1, 2, 3])) {
  const readBytes = vi.fn(async () => bytes);
  const createObjectUrl = vi.fn(() => 'blob:asset-1');
  const revokeObjectUrl = vi.fn();
  const resolver = createAssetResolver({ readBytes, createObjectUrl, revokeObjectUrl });
  return { resolver, readBytes, createObjectUrl, revokeObjectUrl };
}

test('工作区图片解析为 object URL 并缓存', async () => {
  const { resolver, readBytes, createObjectUrl } = setup();
  await expect(resolver.resolve('./attachments/abc.png')).resolves.toBe('blob:asset-1');
  await expect(resolver.resolve('attachments/abc.png')).resolves.toBe('blob:asset-1');
  expect(readBytes).toHaveBeenCalledTimes(1);
  expect(createObjectUrl).toHaveBeenCalledTimes(1);
});

test('非法路径直接拒绝，不读取文件', async () => {
  const { resolver, readBytes } = setup();
  for (const path of ['../secret.png', '/etc/passwd', 'https://example.com/a.png', 'a\\b.png']) {
    await expect(resolver.resolve(path)).resolves.toBeNull();
  }
  expect(readBytes).not.toHaveBeenCalled();
});

test('读取失败返回 null 而不是抛错', async () => {
  const resolver = createAssetResolver({
    readBytes: async () => {
      throw new Error('missing');
    },
    createObjectUrl: () => 'blob:unused',
  });
  await expect(resolver.resolve('attachments/missing.png')).resolves.toBeNull();
});

test('dispose 释放全部 object URL 并清空缓存', async () => {
  const { resolver, revokeObjectUrl, readBytes } = setup();
  await resolver.resolve('attachments/abc.png');
  resolver.dispose();
  await resolver.resolve('attachments/abc.png');
  expect(revokeObjectUrl).toHaveBeenCalledWith('blob:asset-1');
  expect(readBytes).toHaveBeenCalledTimes(2);
});

test('按扩展名推断 MIME，未知扩展名回退为二进制流', async () => {
  const blobs: Blob[] = [];
  const resolver = createAssetResolver({
    readBytes: async () => new Uint8Array([1]),
    createObjectUrl: (blob) => {
      blobs.push(blob);
      return `blob:${blobs.length}`;
    },
  });
  await resolver.resolve('attachments/a.png');
  await resolver.resolve('attachments/b.unknown');
  expect(blobs[0]?.type).toBe('image/png');
  expect(blobs[1]?.type).toBe('application/octet-stream');
});

test('未注入 URL 工厂时回落到全局 object URL 并在释放时回收', async () => {
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:global');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const resolver = createAssetResolver({ readBytes: async () => new Uint8Array([1]) });
  await expect(resolver.resolve('attachments/a.png')).resolves.toBe('blob:global');
  resolver.dispose();
  expect(revoke).toHaveBeenCalledWith('blob:global');
  create.mockRestore();
  revoke.mockRestore();
});
