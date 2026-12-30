import { createMemoryKeyValueStore } from '@adapters';
import { createLocaleStore } from '@services';
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { LocaleProvider } from '../i18n/locale-context';
import { ErrorBanner } from './ErrorBanner';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

test('英文：带错误码显示 CODE ｜ 本地化主文案，按钮与详情为英文', () => {
  const store = createLocaleStore(createMemoryKeyValueStore());
  const onRetry = vi.fn();
  const onHelp = vi.fn();

  render(
    <LocaleProvider store={store}>
      <ErrorBanner
        message="There is not enough disk space."
        code="DISK_FULL"
        detail="ENOSPC: no space left on device"
        retryable
        onRetry={onRetry}
        onHelp={onHelp}
      />
    </LocaleProvider>,
  );
  act(() => store.set('en'));

  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('DISK_FULL ｜ There is not enough disk space.');
  expect(alert).not.toHaveTextContent('There is not enough disk space.:');
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'View help' })).toBeInTheDocument();
  expect(screen.getByText('Details')).toBeInTheDocument();
});

test('英文：message 与 guidance.message 不同才追加分隔符与原始 message，默认动作为 Handle', () => {
  const store = createLocaleStore(createMemoryKeyValueStore());

  render(
    <LocaleProvider store={store}>
      <ErrorBanner message="Write failed" code="DISK_FULL" onAction={vi.fn()} />
    </LocaleProvider>,
  );
  act(() => store.set('en'));

  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('DISK_FULL ｜ There is not enough disk space.');
  expect(alert).toHaveTextContent('Write failed');
  expect(screen.getByRole('button', { name: 'Free disk space and retry' })).toBeInTheDocument();

  render(
    <LocaleProvider store={store}>
      <ErrorBanner message="Unknown failure" onAction={vi.fn()} />
    </LocaleProvider>,
  );
  expect(screen.getByRole('button', { name: 'Handle' })).toBeInTheDocument();
});

test('简体：带错误码输出与原格式一致的中文主文案、按钮与详情', () => {
  const store = createLocaleStore(createMemoryKeyValueStore());

  render(
    <LocaleProvider store={store}>
      <ErrorBanner
        message="写入失败"
        code="DISK_FULL"
        detail="磁盘已满"
        retryable
        onRetry={vi.fn()}
        onHelp={vi.fn()}
      />
    </LocaleProvider>,
  );

  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('DISK_FULL ｜ 磁盘空间不足：写入失败');
  expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '查看帮助' })).toBeInTheDocument();
  expect(screen.getByText('详情')).toBeInTheDocument();
});
