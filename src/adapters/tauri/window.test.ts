import { expect, test, vi } from 'vitest';

const startDragging = vi.fn();
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ startDragging }),
}));

test('顶栏拖拽走原生 startDragging', async () => {
  const { startWindowDrag } = await import('./window');
  startDragging.mockResolvedValue(undefined);

  await startWindowDrag();

  expect(startDragging).toHaveBeenCalledTimes(1);
});

test('没有原生窗口（浏览器预览）时吞掉错误，不影响点击', async () => {
  const { startWindowDrag } = await import('./window');
  startDragging.mockRejectedValue(new Error('not a tauri window'));

  await expect(startWindowDrag()).resolves.toBeUndefined();
});
