import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { MarkdownImage } from './MarkdownImage';

afterEach(() => {
  vi.restoreAllMocks();
});

test('data URL 直接渲染，不调用工作区解析器', async () => {
  const resolveAsset = vi.fn(async () => null);
  render(<MarkdownImage src="data:image/png;base64,AAA" alt="内嵌" resolveAsset={resolveAsset} />);

  expect(await screen.findByRole('img', { name: '内嵌' })).toHaveAttribute(
    'src',
    'data:image/png;base64,AAA',
  );
  expect(resolveAsset).not.toHaveBeenCalled();
});

test('工作区图片解析中显示占位，成功后渲染并可开合灯箱', async () => {
  let resolve!: (value: string | null) => void;
  const pending = new Promise<string | null>((done) => {
    resolve = done;
  });
  render(<MarkdownImage src="attachments/a.png" alt="拓扑" resolveAsset={() => pending} />);

  expect(screen.getByText('正在载入图片…')).toBeInTheDocument();
  resolve('blob:touchstone');
  expect(await screen.findByRole('img', { name: '拓扑' })).toHaveAttribute(
    'src',
    'blob:touchstone',
  );

  await userEvent.click(screen.getByRole('button', { name: '查看图片：拓扑' }));
  expect(screen.getByRole('dialog', { name: '拓扑' })).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: '拓扑' }).parentElement).toBe(document.body);

  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  await userEvent.click(screen.getByRole('button', { name: '查看图片：拓扑' }));
  await userEvent.click(screen.getByRole('button', { name: '关闭图片' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('越界路径与绝对路径都直接判为缺失，不发请求', async () => {
  const resolveAsset = vi.fn(async () => 'blob:x');
  const { rerender } = render(
    <MarkdownImage src="../secret.png" alt="越界" resolveAsset={resolveAsset} />,
  );
  expect(screen.getByRole('img', { name: '越界' })).toHaveTextContent('图片未找到');

  rerender(<MarkdownImage src="/etc/passwd" alt="绝对" resolveAsset={resolveAsset} />);
  expect(screen.getByRole('img', { name: '绝对' })).toHaveTextContent('图片未找到');
  expect(resolveAsset).not.toHaveBeenCalled();
});

test('解析器返回空值时显示缺失占位', async () => {
  render(<MarkdownImage src="attachments/gone.png" alt="已删" resolveAsset={async () => null} />);
  await waitFor(() =>
    expect(screen.getByRole('img', { name: '已删' })).toHaveTextContent('图片未找到'),
  );
});
