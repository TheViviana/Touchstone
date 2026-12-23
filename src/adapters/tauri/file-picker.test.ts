import { expect, test, vi } from 'vitest';

const openDialog = vi.fn();
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: (...args: unknown[]) => openDialog(...args) }));

test('单选返回单条路径，多选原样返回，取消返回空数组', async () => {
  const { createTauriFilePicker } = await import('./file-picker');
  const picker = createTauriFilePicker();

  openDialog.mockResolvedValue('/tmp/a.md');
  expect(await picker.pick()).toEqual(['/tmp/a.md']);

  openDialog.mockResolvedValue(['/tmp/a.md', '/tmp/b.pdf']);
  expect(await picker.pick({ extensions: ['md', 'pdf'] })).toEqual(['/tmp/a.md', '/tmp/b.pdf']);
  expect(openDialog).toHaveBeenLastCalledWith(
    expect.objectContaining({
      multiple: true,
      filters: [{ name: '可导入文档', extensions: ['md', 'pdf'] }],
    }),
  );

  openDialog.mockResolvedValue(null);
  expect(await picker.pick()).toEqual([]);
});
