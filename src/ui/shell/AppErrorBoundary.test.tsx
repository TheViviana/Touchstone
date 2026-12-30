import { TouchstoneError } from '@kernel';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { AppErrorBoundary } from './AppErrorBoundary';

function Bomb({ message }: { message: string }): never {
  throw new Error(message);
}

function CodedBomb(): never {
  throw new TouchstoneError('STATE_INVALID', '打开 /Users/alice/vault 失败');
}

test('无错误时渲染子组件', () => {
  render(
    <AppErrorBoundary>
      <div>应用正常</div>
    </AppErrorBoundary>,
  );
  expect(screen.getByText('应用正常')).toBeInTheDocument();
});

test('子组件抛错时渲染降级 UI，展示错误并可导出诊断 / 重新加载', async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const onExport = vi.fn();
  const onReload = vi.fn();
  const user = userEvent.setup();

  render(
    <AppErrorBoundary onExportDiagnostics={onExport} onReload={onReload}>
      <Bomb message="渲染炸了" />
    </AppErrorBoundary>,
  );

  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.getByText(/渲染炸了/)).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /导出诊断包/ }));
  expect(onExport).toHaveBeenCalledOnce();

  await user.click(screen.getByRole('button', { name: /重新加载/ }));
  expect(onReload).toHaveBeenCalledOnce();

  spy.mockRestore();
});

test('未传 onExportDiagnostics 时降级 UI 不展示导出按钮', () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  render(
    <AppErrorBoundary>
      <CodedBomb />
    </AppErrorBoundary>,
  );

  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.getByTestId('app-crash-message')).toHaveTextContent(
    'STATE_INVALID ｜ 操作状态已变化，请刷新后重试',
  );
  expect(screen.getByTestId('app-crash-detail')).toHaveTextContent('打开 <home>/vault 失败');
  expect(screen.queryByText(/Users\/alice/)).toBeNull();
  expect(screen.queryByRole('button', { name: /导出诊断包/ })).toBeNull();
  expect(screen.getByRole('button', { name: /重新加载/ })).toBeInTheDocument();

  spy.mockRestore();
});

test('导出诊断包期间禁用按钮并提示进度，成功后展示结果', async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  let finish: (() => void) | undefined;
  const onExport = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const user = userEvent.setup();

  render(
    <AppErrorBoundary onExportDiagnostics={onExport}>
      <Bomb message="渲染炸了" />
    </AppErrorBoundary>,
  );

  await user.click(screen.getByRole('button', { name: /导出诊断包/ }));
  expect(screen.getByRole('button', { name: /正在导出/ })).toBeDisabled();
  expect(screen.getByTestId('app-crash-export')).toHaveTextContent('正在导出诊断包…');

  finish?.();
  await vi.waitFor(() =>
    expect(screen.getByTestId('app-crash-export')).toHaveTextContent('已导出诊断包'),
  );
  expect(screen.getByRole('button', { name: /导出诊断包/ })).toBeEnabled();

  spy.mockRestore();
});

test('导出诊断包失败时展示脱敏后的可读原因', async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const onExport = vi.fn(async () => {
    throw new Error('写入 /Users/alice/diag 失败');
  });
  const user = userEvent.setup();

  render(
    <AppErrorBoundary onExportDiagnostics={onExport}>
      <Bomb message="渲染炸了" />
    </AppErrorBoundary>,
  );

  await user.click(screen.getByRole('button', { name: /导出诊断包/ }));
  await vi.waitFor(() =>
    expect(screen.getByTestId('app-crash-export')).toHaveTextContent(
      '导出失败：写入 <home>/diag 失败',
    ),
  );
  expect(screen.queryByText(/Users\/alice/)).toBeNull();
  expect(screen.getByRole('button', { name: /导出诊断包/ })).toBeEnabled();

  spy.mockRestore();
});

test('导出诊断包失败且没有错误文本时给出兜底原因', async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const onExport = vi.fn(async () => {
    throw '';
  });
  const user = userEvent.setup();

  render(
    <AppErrorBoundary onExportDiagnostics={onExport}>
      <Bomb message="渲染炸了" />
    </AppErrorBoundary>,
  );

  await user.click(screen.getByRole('button', { name: /导出诊断包/ }));
  await vi.waitFor(() =>
    expect(screen.getByTestId('app-crash-export')).toHaveTextContent('导出失败：未知错误'),
  );

  spy.mockRestore();
});

test('未传 onReload 时点击重新加载触发 window.location.reload', async () => {
  const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const reloadSpy = vi.fn();
  vi.stubGlobal('location', { reload: reloadSpy });
  const user = userEvent.setup();

  render(
    <AppErrorBoundary>
      <Bomb message="崩了" />
    </AppErrorBoundary>,
  );

  await user.click(screen.getByRole('button', { name: /重新加载/ }));
  expect(reloadSpy).toHaveBeenCalledOnce();

  vi.unstubAllGlobals();
  errSpy.mockRestore();
});

test('dataset.locale 为 en 时崩溃页输出英文标题、错误码主文案与按钮', () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  document.documentElement.dataset.locale = 'en';
  try {
    render(
      <AppErrorBoundary onExportDiagnostics={vi.fn()} onReload={vi.fn()}>
        <CodedBomb />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole('heading', { name: 'Application error' })).toBeInTheDocument();
    expect(screen.getByTestId('app-crash-message')).toHaveTextContent(
      'STATE_INVALID ｜ The operation state has changed. Refresh and try again.',
    );
    expect(screen.getByRole('button', { name: 'Export diagnostics' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  } finally {
    delete document.documentElement.dataset.locale;
    spy.mockRestore();
  }
});
