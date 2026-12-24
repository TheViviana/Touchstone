import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { CodeBlock, codeDownloadName } from './CodeBlock';

function stubClipboard(writeText: () => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
});

test('没有语言标识时标为 text，并按纯文本渲染', () => {
  const { container } = render(<CodeBlock code="plain" />);
  expect(screen.getByText('text')).toBeInTheDocument();
  expect(container.querySelector('pre code')?.textContent).toBe('plain');
});

test('已知语言在渲染后替换为高亮片段并转义原始标签', async () => {
  const { container } = render(<CodeBlock code={'const a = 1;\nif (a) {}'} lang="ts" />);
  await waitFor(() => expect(container.querySelector('pre code span.hljs-keyword')).not.toBeNull());
  expect(container.querySelector('pre')?.textContent).not.toContain('hljs-keyword');
});

test('复制成功后按钮短暂显示已复制', async () => {
  const writeText = vi.fn(async () => {});
  stubClipboard(writeText);
  render(<CodeBlock code="npm run check" />);

  await userEvent.click(screen.getByRole('button', { name: '复制' }));

  expect(writeText).toHaveBeenCalledWith('npm run check');
  expect(await screen.findByRole('button', { name: '已复制' })).toBeInTheDocument();
});

test('复制被拒绝时保持原文案，不谎报成功', async () => {
  const writeText = vi.fn(async () => {
    throw new Error('denied');
  });
  stubClipboard(writeText);
  render(<CodeBlock code="x" />);

  await userEvent.click(screen.getByRole('button', { name: '复制' }));

  expect(writeText).toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: '已复制' })).toBeNull();
});

test('卸载时清理复制提示的定时器', async () => {
  stubClipboard(async () => {});
  const clear = vi.spyOn(globalThis, 'clearTimeout');
  const { unmount } = render(<CodeBlock code="x" />);

  await userEvent.click(screen.getByRole('button', { name: '复制' }));
  unmount();

  expect(clear).toHaveBeenCalled();
});

test('下载按钮生成安全文件名并释放 object URL', async () => {
  const createObjectURL = vi.fn(() => 'blob:mock');
  const revokeObjectURL = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

  try {
    render(<CodeBlock code="print('你好')" lang="py" />);
    await userEvent.click(screen.getByRole('button', { name: '下载' }));

    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  } finally {
    click.mockRestore();
    Object.defineProperty(URL, 'createObjectURL', { value: originalCreate, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: originalRevoke, configurable: true });
  }
});

test('下载文件名只接受安全语言标识', () => {
  expect(codeDownloadName('TS')).toBe('snippet.ts');
  expect(codeDownloadName('c++')).toBe('snippet.c++');
  expect(codeDownloadName('../evil')).toBe('snippet.txt');
  expect(codeDownloadName(undefined)).toBe('snippet.txt');
});
