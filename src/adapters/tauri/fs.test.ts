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
    throw { code: 'FILE_NOT_FOUND', message: '文件不存在' };
  });
  await expect(fs.readText('library/a.md')).rejects.toMatchObject({
    code: 'FILE_NOT_FOUND',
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
