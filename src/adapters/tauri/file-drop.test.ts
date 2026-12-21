import { expect, test, vi } from 'vitest';
import type { DragDropPayload } from './file-drop';
import { createTauriFileDrop, toFileDropEvent } from './file-drop';

function fakeTransport() {
  let listener: ((payload: DragDropPayload) => void) | null = null;
  const unlisten = vi.fn();
  const subscribe = vi.fn(async (next: (payload: DragDropPayload) => void) => {
    listener = next;
    return unlisten;
  });
  return {
    transport: { subscribe },
    unlisten,
    emit: (payload: DragDropPayload) => listener?.(payload),
  };
}

test('把 Tauri 拖放载荷映射成拖放事件，over 不改变状态', () => {
  expect(toFileDropEvent({ type: 'enter', paths: ['/tmp/a.md'] })).toEqual({
    kind: 'enter',
    paths: ['/tmp/a.md'],
  });
  expect(toFileDropEvent({ type: 'over' })).toBeNull();
  expect(toFileDropEvent({ type: 'leave' })).toEqual({ kind: 'leave', paths: [] });
  expect(toFileDropEvent({ type: 'drop', paths: ['/tmp/a.md'] })).toEqual({
    kind: 'drop',
    paths: ['/tmp/a.md'],
  });
});

test('订阅原生拖放后按事件类型回调，空路径的 drop 不下发', async () => {
  const { transport, emit } = fakeTransport();
  const handlers = { onEnter: vi.fn(), onLeave: vi.fn(), onDrop: vi.fn() };
  await createTauriFileDrop({ transport })(handlers);

  emit({ type: 'enter', paths: ['/tmp/a.md'] });
  emit({ type: 'over' });
  emit({ type: 'drop', paths: [] });
  emit({ type: 'leave' });
  emit({ type: 'drop', paths: ['/tmp/a.md'] });

  expect(handlers.onEnter).toHaveBeenCalledWith(['/tmp/a.md']);
  expect(handlers.onLeave).toHaveBeenCalledTimes(1);
  expect(handlers.onDrop).toHaveBeenCalledTimes(1);
  expect(handlers.onDrop).toHaveBeenCalledWith(['/tmp/a.md']);
});

test('订阅返回的取消函数原样透出，供界面卸载时解绑', async () => {
  const { transport, unlisten } = fakeTransport();

  const off = await createTauriFileDrop({ transport })({ onDrop: vi.fn() });

  expect(transport.subscribe).toHaveBeenCalledTimes(1);
  expect(off).toBe(unlisten);
});
