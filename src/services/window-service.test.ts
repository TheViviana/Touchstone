import { expect, test, vi } from 'vitest';
import { createWindowService } from './window-service';

test('窗口服务暴露注入的拖拽函数', async () => {
  const startDragging = vi.fn().mockResolvedValue(undefined);
  const service = createWindowService({ startDragging });
  await service.startDragging();
  expect(startDragging).toHaveBeenCalledTimes(1);
});
