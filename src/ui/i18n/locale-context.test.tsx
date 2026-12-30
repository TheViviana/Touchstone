import { createMemoryKeyValueStore } from '@adapters';
import { createLocaleStore } from '@services';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { LocaleProvider, useLocale, useSetLocale, useT } from './locale-context';

function Probe() {
  const locale = useLocale();
  const t = useT();
  const setLocale = useSetLocale();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="title">{t('settings.general.languageTitle')}</span>
      <button type="button" onClick={() => setLocale('en')}>
        to-en
      </button>
      <button type="button" onClick={() => setLocale('zh-Hant')}>
        to-hant
      </button>
    </div>
  );
}

test('未挂 Provider 的孤立组件默认得到 zh-Hans', () => {
  render(<Probe />);
  expect(screen.getByTestId('locale')).toHaveTextContent('zh-Hans');
  expect(screen.getByTestId('title')).toHaveTextContent('界面语言');
  fireEvent.click(screen.getByText('to-en'));
  expect(screen.getByTestId('locale')).toHaveTextContent('zh-Hans');
});

test('LocaleProvider 订阅 store：切换语言立即更新文案与 html lang', () => {
  const store = createLocaleStore(createMemoryKeyValueStore());
  render(
    <LocaleProvider store={store}>
      <Probe />
    </LocaleProvider>,
  );
  expect(screen.getByTestId('locale')).toHaveTextContent('zh-Hans');
  expect(screen.getByTestId('title')).toHaveTextContent('界面语言');
  expect(document.documentElement.lang).toBe('zh-CN');

  fireEvent.click(screen.getByText('to-en'));
  expect(screen.getByTestId('locale')).toHaveTextContent('en');
  expect(screen.getByTestId('title')).toHaveTextContent('Interface language');
  expect(document.documentElement.lang).toBe('en');

  fireEvent.click(screen.getByText('to-hant'));
  expect(screen.getByTestId('locale')).toHaveTextContent('zh-Hant');
  expect(screen.getByTestId('title')).toHaveTextContent('介面語言');
  expect(document.documentElement.lang).toBe('zh-TW');
});
