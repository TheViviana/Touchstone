import { expect, test, vi } from 'vitest';
import {
  requestOnboardingRestart,
  requestOpenSettings,
  subscribeOpenSettings,
  type SettingsPage,
} from './settings-events';
import { searchSettings } from './settings-search';

test('设置搜索忽略纯空白查询，非法页打开事件不会广播', () => {
  expect(searchSettings((key) => key, '   ')).toEqual([]);
  const handler = vi.fn();
  const unsubscribe = subscribeOpenSettings(handler);
  requestOpenSettings('unknown' as SettingsPage);
  expect(handler).not.toHaveBeenCalled();
  unsubscribe();
});

test('没有 window 的运行环境安全忽略打开设置与重启引导事件', () => {
  vi.stubGlobal('window', undefined);
  expect(() => {
    requestOpenSettings('models');
    requestOnboardingRestart();
  }).not.toThrow();
  vi.unstubAllGlobals();
});
