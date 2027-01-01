import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SettingsPage } from '../ui/settings/settings-events';
import { settingsTabForPage } from '../ui/settings/settings-pages';

/**
 * 测试辅助：在顶部一级分区页签中切到目标设置所属分区；分区内所有小节直接渲染，
 * 等目标面板出现后即可操作该页控件。
 */
export async function openSettingsDetail(page: SettingsPage) {
  if (!screen.queryByTestId('settings-dialog')) throw new Error('设置窗口尚未打开');
  const tab = settingsTabForPage(page);
  const button = screen.getByTestId(`settings-tab-${tab.id}`);
  if (button.getAttribute('aria-current') !== 'page') await userEvent.click(button);
  await screen.findByTestId(`settings-panel-${page}`);
}
