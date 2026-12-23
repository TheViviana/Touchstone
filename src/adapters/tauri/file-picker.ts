import { open } from '@tauri-apps/plugin-dialog';
import type { FilePicker } from '@ports';

/**
 * 桌面端系统文件选择：macOS 打开访达面板、Windows 打开资源管理器。
 * 取消返回空数组；失败向上抛，由界面决定提示方式。
 */
export function createTauriFilePicker(): FilePicker {
  return {
    async pick(options = {}) {
      const extensions = options.extensions ?? [];
      const picked = await open({
        multiple: true,
        directory: false,
        title: '选择要导入的文件',
        ...(extensions.length > 0 ? { filters: [{ name: '可导入文档', extensions }] } : {}),
      });
      if (Array.isArray(picked)) return picked;
      return typeof picked === 'string' ? [picked] : [];
    },
  };
}
