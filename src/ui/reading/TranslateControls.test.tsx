import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { TranslateControls } from './TranslateControls';
import type { TranslationState } from './useTranslation';

function state(patch: Partial<TranslationState>): TranslationState {
  return { status: 'streaming', segments: [], progress: null, error: null, ...patch };
}

test('未接入翻译服务时不渲染任何按钮', () => {
  const { container } = render(
    <TranslateControls
      available={false}
      state={null}
      onStart={() => undefined}
      onCancel={() => undefined}
      onDismiss={() => undefined}
    />,
  );
  expect(container).toBeEmptyDOMElement();
});

test('流式期间显示进度并可取消', async () => {
  const onCancel = vi.fn();
  render(
    <TranslateControls
      available
      state={state({ progress: { done: 3, total: 12 } })}
      onStart={() => undefined}
      onCancel={onCancel}
      onDismiss={() => undefined}
    />,
  );
  expect(screen.getByRole('button', { name: '翻译正文' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '翻译正文' })).toHaveTextContent('翻译 3/12');
  await userEvent.click(screen.getByRole('button', { name: '取消翻译' }));
  expect(onCancel).toHaveBeenCalled();
});

test('完成后可重新翻译或关闭译文', async () => {
  const onStart = vi.fn();
  const onDismiss = vi.fn();
  render(
    <TranslateControls
      available
      state={state({ status: 'done' })}
      onStart={onStart}
      onCancel={() => undefined}
      onDismiss={onDismiss}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: '翻译正文' }));
  expect(onStart).toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: '关闭译文' }));
  expect(onDismiss).toHaveBeenCalled();
});
