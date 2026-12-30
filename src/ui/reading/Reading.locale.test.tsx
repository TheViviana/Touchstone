import type { ReactNode } from 'react';
import { act, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { parseArticleOutline } from '@kernel';
import type { TranslateService } from '@services';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { LocaleProvider } from '../i18n/locale-context';
import { ArticleOutline } from './ArticleOutline';
import { TranslateControls } from './TranslateControls';
import { useTranslation } from './useTranslation';

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

function englishServices() {
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

test('English：TranslateControls 翻译/进度/取消/关闭译文文案为英文且回调不变', async () => {
  const services = englishServices();
  const onCancel = vi.fn();
  const first = renderWithServices(
    <TranslateControls
      available
      state={{ status: 'streaming', segments: [], progress: { done: 3, total: 12 }, error: null }}
      onStart={vi.fn()}
      onCancel={onCancel}
      onDismiss={vi.fn()}
    />,
    services,
  );
  const start = screen.getByRole('button', { name: 'Translate note' });
  expect(start).toBeDisabled();
  expect(start).toHaveTextContent('Translate 3/12');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel translation' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  first.unmount();

  const onDismiss = vi.fn();
  renderWithServices(
    <TranslateControls
      available
      state={{ status: 'done', segments: [], progress: null, error: null }}
      onStart={vi.fn()}
      onCancel={vi.fn()}
      onDismiss={onDismiss}
    />,
    services,
  );
  expect(screen.getByRole('button', { name: 'Translate note' })).toHaveTextContent('Translate');
  await userEvent.click(screen.getByRole('button', { name: 'Close translation' }));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

test('English：useTranslation 提示为英文且提交的目标语言值保持中文不变', () => {
  const services = englishServices();
  const start = vi.fn(
    (args: Parameters<TranslateService['start']>[0]) =>
      new Promise<void>(() => {
        void args;
      }),
  );
  const service = { start, cancel: vi.fn() } as unknown as TranslateService;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LocaleProvider store={services.locale}>{children}</LocaleProvider>
  );
  const { result } = renderHook(() => useTranslation({ service, text: '甲。', noteId: 'n1' }), {
    wrapper,
  });
  act(() => result.current.start());
  expect(start).toHaveBeenCalledWith(expect.objectContaining({ targetLang: '中文', locale: 'en' }));

  const notice = vi.fn();
  const missing = renderHook(
    () => useTranslation({ service: undefined, text: '甲。', noteId: 'n1', onNotice: notice }),
    { wrapper },
  );
  act(() => missing.result.current.start());
  expect(notice).toHaveBeenCalledWith('Translation service is not connected');
});

test('English：ArticleOutline 大纲标签与级别为英文，用户标题保持原文', async () => {
  const services = englishServices();
  const host = document.createElement('div');
  host.innerHTML = '<h2 data-heading-id="a">部署</h2>';
  document.body.append(host);
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;
  const items = parseArticleOutline('# 概览\n\n## 部署');
  renderWithServices(<ArticleOutline items={items} mode="read" hostRef={hostRef} />, services);

  expect(screen.getByRole('navigation', { name: 'Article outline' })).toBeInTheDocument();
  const dots = screen.getAllByRole('button');
  expect(dots[0]).toHaveAccessibleName('Heading 1: 概览');
  const deploy = screen.getByRole('button', { name: 'Heading 2: 部署' });
  await userEvent.hover(deploy);
  expect(screen.getByText('Heading 2')).toBeInTheDocument();
  host.remove();
});
