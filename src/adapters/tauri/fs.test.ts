import { expect, test, vi } from 'vitest';
import { createTauriFs } from './fs';

test('工作区外的路径被拒绝', async () => {
  const invoke = vi.fn();
  const fs = createTauriFs(invoke);
  await expect(fs.readText('../etc/passwd')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  await expect(fs.writeAtomic('/tmp/a.md', 'x')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  expect(invoke).not.toHaveBeenCalled();
});

test('Rust 错误对象映射为 TouchstoneError', async () => {
  const fs = createTauriFs(async () => {
    throw { code: 'STATE_INVALID', message: '文件不存在' };
  });
  await expect(fs.readText('library/a.md')).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '文件不存在',
  });
});

test('调用参数使用相对路径', async () => {
  const invoke = vi.fn().mockResolvedValue({ hash: 'h', bytes: 1 });
  const fs = createTauriFs(invoke);
  await fs.writeAtomic('library/a.md', 'x');
  expect(invoke).toHaveBeenCalledWith('fs_write_atomic', {
    path: 'library/a.md',
    contents: 'x',
  });
});

test('按字节读取兼容 Uint8Array 与数字数组', async () => {
  const invoke = vi.fn().mockResolvedValueOnce(new Uint8Array([1, 2, 3]));
  const fs = createTauriFs(invoke);
  await expect(fs.readBytes('inbox/originals/a.pdf')).resolves.toEqual(new Uint8Array([1, 2, 3]));

  const fallback = createTauriFs(vi.fn().mockResolvedValue([4, 5]));
  await expect(fallback.readBytes('inbox/originals/b.pdf')).resolves.toEqual(
    new Uint8Array([4, 5]),
  );
});

test('二进制写入以数字数组过桥，返回哈希与字节数', async () => {
  const invoke = vi.fn().mockResolvedValue({ hash: 'h', bytes: 2 });
  const fs = createTauriFs(invoke);

  await expect(fs.writeBytes('attachments/a.png', new Uint8Array([1, 2]))).resolves.toEqual({
    hash: 'h',
    bytes: 2,
  });
  expect(invoke).toHaveBeenCalledWith('fs_write_bytes', {
    path: 'attachments/a.png',
    bytes: [1, 2],
  });
});

test('二进制写入同样拒绝工作区外路径', async () => {
  const invoke = vi.fn();
  const fs = createTauriFs(invoke);
  await expect(
    fs.writeBytes('attachments/../../etc/passwd', new Uint8Array([1])),
  ).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  expect(invoke).not.toHaveBeenCalled();
});
