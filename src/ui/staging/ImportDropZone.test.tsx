import type { FileDropHandlers } from '@ports';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FilePicker } from '@services';
import { afterEach, expect, test, vi } from 'vitest';
import { ImportDropZone } from './ImportDropZone';

afterEach(() => {
  vi.restoreAllMocks();
});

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

test('导入完成后把「正在导入」替换为结果提示', async () => {
  const onImport = vi.fn().mockResolvedValue(undefined);
  render(<ImportDropZone onImport={onImport} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(screen.getByText(/正在导入/)).toBeInTheDocument();
  expect(await screen.findByText('导入处理完成，结果见下方待审核区')).toBeInTheDocument();
});

test('导入失败时给出失败提示', async () => {
  const onImport = vi.fn().mockRejectedValue(new Error('boom'));
  render(<ImportDropZone onImport={onImport} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(await screen.findByText('导入失败，请查看下方错误信息')).toBeInTheDocument();
});

test('组件卸载时解除原生拖放订阅', async () => {
  const off = vi.fn();
  const subscribe = vi.fn(async () => off);
  const { unmount } = render(<ImportDropZone onImport={vi.fn()} subscribe={subscribe} />);
  await waitFor(() => expect(subscribe).toHaveBeenCalled());

  unmount();

  expect(off).toHaveBeenCalledTimes(1);
});

function pickerStub(result: string[] | Error): FilePicker & { pick: ReturnType<typeof vi.fn> } {
  return {
    pick: vi.fn(async () => {
      if (result instanceof Error) throw result;
      return result;
    }),
  } as FilePicker & { pick: ReturnType<typeof vi.fn> };
}

test('点击导入区打开系统文件框，选中的路径直接交给导入回调', async () => {
  const picker = pickerStub(['/tmp/a.md', '/tmp/b.pdf']);
  const onImport = vi.fn().mockResolvedValue(undefined);
  render(<ImportDropZone onImport={onImport} picker={picker} />);

  await userEvent.click(screen.getByTestId('import-dropzone'));

  expect(picker.pick).toHaveBeenCalledWith({ extensions: expect.arrayContaining(['pdf', 'md']) });
  expect(onImport).toHaveBeenCalledWith(['/tmp/a.md', '/tmp/b.pdf']);
  expect(await screen.findByText('导入处理完成，结果见下方待审核区')).toBeInTheDocument();
});

test('取消选择时什么都不导入', async () => {
  const picker = pickerStub([]);
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} picker={picker} />);

  await userEvent.click(screen.getByTestId('import-dropzone'));

  expect(onImport).not.toHaveBeenCalled();
});

test('没有文件选择端口（浏览器预览）时提示改用拖入', async () => {
  render(<ImportDropZone onImport={vi.fn()} />);

  await userEvent.click(screen.getByTestId('import-dropzone'));

  expect(screen.getByText(/请把文件拖入此区域/)).toBeInTheDocument();
});

test('打开文件框失败时提示改用拖入', async () => {
  render(<ImportDropZone onImport={vi.fn()} picker={pickerStub(new Error('denied'))} />);

  await userEvent.click(screen.getByTestId('import-dropzone'));

  expect(await screen.findByText(/打开文件选择框失败/)).toBeInTheDocument();
});
