import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { fakeSettings } from '../../test/settings-button-helpers';
import { scopeConfigForm, useConfigForm, type ConfigFormState } from './useConfigForm';

function fakeConfig(overrides: Partial<ConfigFormState> = {}): ConfigFormState {
  return {
    values: null,
    dirty: false,
    loading: false,
    saving: false,
    error: '读取失败',
    errorCode: 'CONFIG_READ_FAILED',
    errorDetail: '磁盘损坏',
    message: '已保存',
    feedbackOwner: null,
    reload: vi.fn(async () => {}),
    update: vi.fn(),
    save: vi.fn(async () => null),
    discard: vi.fn(),
    ...overrides,
  };
}

test('scopeConfigForm 只向所属小节暴露保存提示与错误，并把操作归属传给源表单', async () => {
  const raw = fakeConfig();
  const primary = scopeConfigForm(raw, 'models', true);
  expect(primary.message).toBe('');
  expect(primary.error).toBe('读取失败');
  expect(primary.errorCode).toBe('CONFIG_READ_FAILED');
  expect(primary.errorDetail).toBe('磁盘损坏');
  primary.update({ ragTopn: 9 });
  await primary.save();
  expect(raw.update).toHaveBeenCalledWith({ ragTopn: 9 }, 'models');
  expect(raw.save).toHaveBeenCalledWith('models');

  const nonPrimary = scopeConfigForm(raw, 'tasks', false);
  expect(nonPrimary.error).toBe('');
  expect(nonPrimary.errorCode).toBe('');
  expect(nonPrimary.errorDetail).toBe('');
  expect(nonPrimary.values).toBeNull();
});

test('useConfigForm 无设置服务时不写草稿，保存安全返回空值', async () => {
  const { result } = renderHook(() => useConfigForm(undefined));
  expect(result.current.values).toBeNull();
  act(() => result.current.update({ ragTopn: 5 }));
  expect(result.current.values).toBeNull();
  act(() => result.current.update({ ragTopn: 6 }, 'models'));
  expect(result.current.feedbackOwner).toBe('models');
  await act(async () => {
    await expect(result.current.save()).resolves.toBeNull();
    await expect(result.current.save('tasks')).resolves.toBeNull();
  });
});

test('useConfigForm 成功保存记录归属与提示，失败保存显示错误与细节', async () => {
  const settings = fakeSettings();
  const ok = renderHook(() => useConfigForm(settings));
  await waitFor(() => expect(ok.result.current.values).not.toBeNull());
  act(() => ok.result.current.update({ ragTopn: 9 }, 'tasks'));
  expect(ok.result.current.dirty).toBe(true);
  let saved: unknown = null;
  await act(async () => {
    saved = await ok.result.current.save('tasks');
  });
  expect(saved).not.toBeNull();
  expect(ok.result.current.feedbackOwner).toBe('tasks');
  expect(ok.result.current.message).toContain('配置已保存到 config.toml');
  expect(ok.result.current.dirty).toBe(false);
  act(() => ok.result.current.update({ ragTopn: 12 }, 'models'));
  expect(ok.result.current.dirty).toBe(true);
  act(() => ok.result.current.discard());
  expect(ok.result.current.values?.ragTopn).toBe(9);
  expect(ok.result.current.dirty).toBe(false);
  expect(ok.result.current.feedbackOwner).toBeNull();

  const failing = fakeSettings({ saveError: '写盘失败' });
  const bad = renderHook(() => useConfigForm(failing));
  await waitFor(() => expect(bad.result.current.values).not.toBeNull());
  act(() => bad.result.current.update({ ragTopn: 10 }));
  await act(async () => {
    await bad.result.current.save();
  });
  expect(bad.result.current.error).toBe('保存配置失败');
  expect(bad.result.current.errorDetail).toBe('写盘失败');
});

test('scopeConfigForm 在操作归属其他小节时隐藏提示，归属自身时展示', async () => {
  const owned = fakeConfig({ feedbackOwner: 'tasks', message: '路由已保存', values: null });
  const own = scopeConfigForm(owned, 'tasks', false);
  expect(own.message).toBe('路由已保存');
  expect(own.error).toBe('读取失败');

  const other = scopeConfigForm(owned, 'models', true);
  expect(other.message).toBe('');
  expect(other.error).toBe('');
  expect(other.errorCode).toBe('');
  expect(other.errorDetail).toBe('');
});
