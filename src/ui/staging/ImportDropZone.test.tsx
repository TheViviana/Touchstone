import { fireEvent, render, screen } from '@testing-library/react';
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
