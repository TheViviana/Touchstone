import { expect, test, vi } from 'vitest';
import type { DragDropPayload, DragDropTransport } from './file-drop';
import { createTauriFileDrop, toFileDropEvent } from './file-drop';

function transportStub() {
  const listeners: Array<(payload: DragDropPayload) => void> = [];
  const off = vi.fn();
  const transport: DragDropTransport = {
    subscribe: async (listener) => {
      listeners.push(listener);
      return off;
    },
  };
  return { transport, listeners, off };
}

test('enter / leave / drop 分别映射到端口回调，未知类型忽略', () => {
  expect(toFileDropEvent({ type: 'over' })).toBeNull();
  expect(toFileDropEvent({ type: 'enter', paths: ['/a.md'] })).toEqual({
    kind: 'enter',
    paths: ['/a.md'],
  });
  expect(toFileDropEvent({ type: 'leave' })).toEqual({ kind: 'leave', paths: [] });
});

test('空路径的 drop 视为无效拖放，不下发导入', async () => {
  const { transport, listeners } = transportStub();
  const handlers = { onEnter: vi.fn(), onLeave: vi.fn(), onDrop: vi.fn() };
  await createTauriFileDrop({ transport })(handlers);

  listeners[0]!({ type: 'enter', paths: ['/a.md'] });
  listeners[0]!({ type: 'leave' });
  listeners[0]!({ type: 'drop', paths: [] });
  expect(handlers.onEnter).toHaveBeenCalledWith(['/a.md']);
  expect(handlers.onLeave).toHaveBeenCalledTimes(1);
  expect(handlers.onDrop).not.toHaveBeenCalled();

  listeners[0]!({ type: 'drop', paths: ['/a.md'] });
  expect(handlers.onDrop).toHaveBeenCalledWith(['/a.md']);
});

test('缺少可选回调时不抛错，且订阅可解除', async () => {
  const { transport, listeners, off } = transportStub();
  const unsubscribe = await createTauriFileDrop({ transport })({ onDrop: vi.fn() });

  expect(() => {
    listeners[0]!({ type: 'enter', paths: ['/a.md'] });
    listeners[0]!({ type: 'leave' });
    listeners[0]!({ type: 'over' });
  }).not.toThrow();

  unsubscribe();
  expect(off).toHaveBeenCalledTimes(1);
});
