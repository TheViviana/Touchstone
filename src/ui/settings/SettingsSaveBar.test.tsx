import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { SettingsSaveBar } from './SettingsSaveBar';

afterEach(() => {
  vi.useRealTimers();
});

test('保存栏在无更改、无提示、无错误时不渲染', () => {
  renderWithServices(<SettingsSaveBar onSave={vi.fn()} saveLabel="保存设置" testId="save" />);
  expect(screen.queryByTestId('settings-savebar')).not.toBeInTheDocument();
});

test('有更改时显示未保存状态与放弃更改，保存中禁用操作', () => {
  const onSave = vi.fn();
  const onDiscard = vi.fn();
  const view = renderWithServices(
    <SettingsSaveBar
      dirty
      onSave={onSave}
      onDiscard={onDiscard}
      saveLabel="保存设置"
      testId="save"
    />,
  );
  expect(screen.getByTestId('settings-savebar-status')).toHaveTextContent('未保存更改');
  fireEvent.click(screen.getByTestId('settings-savebar-discard'));
  expect(onDiscard).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByTestId('save'));
  expect(onSave).toHaveBeenCalledTimes(1);

  view.rerender(
    <SettingsSaveBar
      dirty
      saving
      onSave={onSave}
      onDiscard={onDiscard}
      saveLabel="保存设置"
      testId="save"
    />,
  );
  expect(screen.getByTestId('save')).toBeDisabled();
  expect(screen.getByTestId('save')).toHaveTextContent('保存中…');
  expect(screen.getByTestId('settings-savebar-discard')).toBeDisabled();
});

test('错误横幅单独展示且无更改时保留保存栏', () => {
  renderWithServices(
    <SettingsSaveBar
      onSave={vi.fn()}
      saveLabel="保存设置"
      testId="save"
      error={<span role="alert">保存失败</span>}
    />,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('保存失败');
  expect(screen.queryByTestId('settings-savebar-status')).not.toBeInTheDocument();
  expect(screen.getByTestId('save')).toBeEnabled();
});

test('保存提示短暂展示后自动收起，重新进入未保存状态时不再显示旧提示', () => {
  vi.useFakeTimers();
  let message = '配置已保存到 config.toml';
  const view = renderWithServices(
    <SettingsSaveBar
      message={message}
      onSave={vi.fn()}
      saveLabel="保存设置"
      testId="save"
      statusTestId="status"
    />,
  );
  expect(screen.getByTestId('settings-savebar')).toBeInTheDocument();
  expect(screen.getByTestId('status')).toHaveTextContent('已保存');
  expect(screen.getByText('配置已保存到 config.toml')).toBeInTheDocument();

  act(() => {
    vi.advanceTimersByTime(3000);
  });
  expect(screen.queryByTestId('settings-savebar')).not.toBeInTheDocument();

  message = '已保存（14:22:01）';
  view.rerender(
    <SettingsSaveBar
      message={message}
      onSave={vi.fn()}
      saveLabel="保存设置"
      testId="save"
      statusTestId="status"
    />,
  );
  expect(screen.getByTestId('settings-savebar')).toBeInTheDocument();
  view.rerender(
    <SettingsSaveBar
      dirty
      message={message}
      onSave={vi.fn()}
      saveLabel="保存设置"
      testId="save"
      statusTestId="status"
    />,
  );
  expect(screen.getByTestId('status')).toHaveTextContent('未保存更改');
  expect(screen.queryByText('已保存（14:22:01）')).not.toBeInTheDocument();
});
