import type { SettingsPage } from './settings-events';
import { requestOpenSettings } from './settings-events';

export interface SettingsShortcutProps {
  page: SettingsPage;
  label: string;
}

/** 笔记/知识库界面内的设置快捷入口：打开居中设置窗口并定位到对应分组。 */
export function SettingsShortcut({ page, label }: SettingsShortcutProps) {
  return (
    <button
      type="button"
      className="button"
      data-testid={`settings-shortcut-${page}`}
      onClick={() => requestOpenSettings(page)}
    >
      {label}
    </button>
  );
}
