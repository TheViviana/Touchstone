import type { FileDropHandlers } from '@ports';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ImportDropZone } from './ImportDropZone';

function drop(paths: (string | undefined)[]) {
  return {
    dataTransfer: {
      files: paths.map((path, index) => ({ name: `file-${index}.md`, path })),
    },
  };
}

test('拖入文件时把磁盘路径交给导入回调', () => {
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md', '/tmp/b.md']));

  expect(onImport).toHaveBeenCalledWith(['/tmp/a.md', '/tmp/b.md']);
});

test('没有磁盘路径的文件被忽略并给出提示', () => {
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop([undefined]));

  expect(onImport).not.toHaveBeenCalled();
  expect(screen.getByText(/未取得文件路径/)).toBeInTheDocument();
});

test('禁用时不触发导入', () => {
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} disabled />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(onImport).not.toHaveBeenCalled();
});

test('原生窗口拖放经订阅驱动高亮与导入', async () => {
  let handlers: FileDropHandlers | null = null;
  const subscribe = vi.fn(async (next: FileDropHandlers) => {
    handlers = next;
    return () => undefined;
  });
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} subscribe={subscribe} />);
  await waitFor(() => expect(subscribe).toHaveBeenCalled());

  act(() => handlers?.onEnter?.(['/tmp/a.md']));
  expect(screen.getByTestId('import-dropzone').className).toContain('import-dropzone--over');

  act(() => handlers?.onDrop(['/tmp/a.md']));
  expect(onImport).toHaveBeenCalledWith(['/tmp/a.md']);
  expect(screen.getByTestId('import-dropzone').className).not.toContain('import-dropzone--over');
});

test('组件卸载时解除原生拖放订阅', async () => {
  const off = vi.fn();
  const subscribe = vi.fn(async () => off);
  const { unmount } = render(<ImportDropZone onImport={vi.fn()} subscribe={subscribe} />);
  await waitFor(() => expect(subscribe).toHaveBeenCalled());

  unmount();

  expect(off).toHaveBeenCalledTimes(1);
});
