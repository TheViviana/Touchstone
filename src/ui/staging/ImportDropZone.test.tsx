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

test('禁用时点击与拖入都提示正在导入，不再静默忽略', async () => {
  const picker = pickerStub(['/tmp/a.md']);
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} picker={picker} disabled />);
  const zone = screen.getByTestId('import-dropzone');

  await userEvent.click(zone);
  expect(picker.pick).not.toHaveBeenCalled();
  expect(screen.getByText('正在导入，请等当前文件处理完成')).toBeInTheDocument();

  fireEvent.drop(zone, drop(['/tmp/a.md']));
  expect(onImport).not.toHaveBeenCalled();
  expect(zone).toHaveAttribute('aria-disabled', 'true');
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

test('不支持格式在投喂前报错并带扩展名，不调用导入回调', () => {
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.docx']));

  expect(onImport).not.toHaveBeenCalled();
  expect(screen.getByText(/不支持 \.docx 格式/)).toBeInTheDocument();
});

test('没有扩展名的文件报不支持并给出无扩展名提示', () => {
  const onImport = vi.fn();
  render(<ImportDropZone onImport={onImport} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/README']));

  expect(onImport).not.toHaveBeenCalled();
  expect(screen.getByText(/不支持 无扩展名 格式/)).toBeInTheDocument();
});

test('图片格式已纳入支持范围并交给导入回调', async () => {
  const onImport = vi.fn().mockResolvedValue(undefined);
  const picker = pickerStub(['/tmp/a.png', '/tmp/b.JPG']);
  render(<ImportDropZone onImport={onImport} picker={picker} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.png', '/tmp/b.JPG']));

  expect(onImport).toHaveBeenCalledWith(['/tmp/a.png', '/tmp/b.JPG']);
  expect(screen.getByTestId('import-images-hint')).toHaveTextContent('OCR');

  await userEvent.click(screen.getByTestId('import-dropzone'));
  expect(picker.pick).toHaveBeenCalledWith({ extensions: expect.arrayContaining(['png', 'jpg']) });
});

test('TXT 已纳入支持格式并进入系统选择框扩展名清单', async () => {
  const picker = pickerStub(['/tmp/a.txt']);
  const onImport = vi.fn().mockResolvedValue(undefined);
  render(<ImportDropZone onImport={onImport} picker={picker} />);

  await userEvent.click(screen.getByTestId('import-dropzone'));

  expect(picker.pick).toHaveBeenCalledWith({ extensions: expect.arrayContaining(['txt']) });
  expect(onImport).toHaveBeenCalledWith(['/tmp/a.txt']);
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

test('pathsFromFiles 过滤空值、非对象与空白路径', async () => {
  const { pathsFromFiles } = await import('./ImportDropZone');
  expect(pathsFromFiles(null)).toEqual([]);
  expect(pathsFromFiles(undefined)).toEqual([]);
  expect(
    pathsFromFiles([
      null,
      'raw',
      42,
      { path: '  ' },
      { path: '/tmp/a.md' },
      { path: undefined },
      { path: '/tmp/b.pdf' },
    ]),
  ).toEqual(['/tmp/a.md', '/tmp/b.pdf']);
});

test('原生拖放：空路径提示、禁用时悬停不高亮、订阅失败不影响使用', async () => {
  let handlers: FileDropHandlers | null = null;
  const subscribe = vi.fn(async (next: FileDropHandlers) => {
    handlers = next;
    return () => undefined;
  });
  const onImport = vi.fn();
  const { rerender } = render(<ImportDropZone onImport={onImport} subscribe={subscribe} />);
  await waitFor(() => expect(subscribe).toHaveBeenCalled());

  act(() => handlers?.onDrop([]));
  expect(await screen.findByText('未取得文件路径，请重新选择文件')).toBeInTheDocument();

  rerender(<ImportDropZone onImport={onImport} subscribe={subscribe} disabled />);
  act(() => handlers?.onEnter?.(['/tmp/a.md']));
  expect(screen.getByTestId('import-dropzone').className).not.toContain('import-dropzone--over');

  rerender(
    <ImportDropZone
      onImport={vi.fn()}
      subscribe={vi.fn(async () => Promise.reject(new Error('denied')))}
    />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.getByTestId('import-dropzone')).toBeInTheDocument();
});

test('订阅在卸载后才完成时立即解绑，不再保留监听', async () => {
  let resolveSubscribe: ((off: () => void) => void) | null = null;
  const off = vi.fn();
  const subscribe = vi.fn(
    () =>
      new Promise<() => void>((resolve) => {
        resolveSubscribe = resolve;
      }),
  );
  const { unmount } = render(<ImportDropZone onImport={vi.fn()} subscribe={subscribe} />);
  unmount();

  await act(async () => {
    resolveSubscribe?.(off);
    await Promise.resolve();
  });
  expect(off).toHaveBeenCalledTimes(1);
});

test('HTML5 拖拽悬停高亮、离开取消高亮，禁用时不高亮', () => {
  const { rerender } = render(<ImportDropZone onImport={vi.fn()} />);
  const zone = screen.getByTestId('import-dropzone');

  fireEvent.dragOver(zone);
  expect(zone.className).toContain('import-dropzone--over');
  fireEvent.dragLeave(zone);
  expect(zone.className).not.toContain('import-dropzone--over');

  rerender(<ImportDropZone onImport={vi.fn()} disabled />);
  fireEvent.dragOver(zone);
  expect(zone.className).not.toContain('import-dropzone--over');
});

test('键盘 Enter/Space 触发选择，其他按键忽略；禁用时点击不打开文件框', async () => {
  const picker = pickerStub(['/tmp/a.md']);
  const { rerender } = render(<ImportDropZone onImport={vi.fn()} picker={picker} />);
  const zone = screen.getByTestId('import-dropzone');

  fireEvent.keyDown(zone, { key: 'a' });
  expect(picker.pick).not.toHaveBeenCalled();

  fireEvent.keyDown(zone, { key: 'Enter' });
  await waitFor(() => expect(picker.pick).toHaveBeenCalledTimes(1));

  picker.pick.mockClear();
  fireEvent.keyDown(zone, { key: ' ' });
  await waitFor(() => expect(picker.pick).toHaveBeenCalledTimes(1));

  rerender(<ImportDropZone onImport={vi.fn()} picker={picker} disabled />);
  picker.pick.mockClear();
  await userEvent.click(zone);
  expect(picker.pick).not.toHaveBeenCalled();
});
